use super::{
    Arc, AtomicBool, Mutex, Ordering,
    account::{Account, Backend, Evidence, Result},
};
use serde::Serialize;
use uuid::Uuid;
use zeroize::Zeroizing;

#[derive(Default, Clone)]
pub(crate) struct Connection(Arc<Mutex<Slot>>);

#[derive(Default)]
struct Slot {
    account: Option<Arc<Account>>,
    connected_by: Option<String>,
    operation: Option<Operation>,
}

struct Operation {
    attempt: String,
    request: Option<String>,
    running: Option<Arc<AtomicBool>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Status {
    connected: bool,
    session_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    route: Option<&'static str>,
}

impl Slot {
    fn status(&self) -> Status {
        Status {
            connected: self.account.is_some(),
            route: self
                .account
                .as_ref()
                .filter(|a| matches!(a.backend, Backend::Cli(_)))
                .map(|_| "cli"),
            session_id: self.account.as_ref().map(|a| a.id.clone()),
        }
    }

    fn disconnect(&mut self) {
        if let Some(flag) = self.operation.take().and_then(|op| op.running) {
            flag.store(true, Ordering::Release);
        }
        self.connected_by = None;
        if let Some(account) = self.account.take() {
            account.revoke();
        }
    }
}

pub(crate) struct Job {
    connection: Connection,
    pub cancelled: Arc<AtomicBool>,
    pub account: Option<Arc<Account>>,
}

impl Connection {
    pub(crate) fn status(&self) -> Result<Status> {
        Ok(self.0.lock().map_err(|_| "unavailable")?.status())
    }

    pub(crate) fn disconnect(&self, attempt: Option<&str>) {
        let mut slot = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(id) = attempt
            && slot.connected_by.as_deref() != Some(id)
            && !slot
                .operation
                .as_ref()
                .is_some_and(|op| op.request.is_none() && op.attempt == id)
        {
            return;
        }
        slot.disconnect();
    }

    pub(crate) fn cancel(&self, request_id: &str) {
        let mut slot = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(op) = &slot.operation
            && op.request.as_deref() == Some(request_id)
        {
            if let Some(flag) = &op.running {
                flag.store(true, Ordering::Release);
                if let Some(account) = &slot.account {
                    account.end_selection();
                }
            }
            slot.operation = None;
        }
    }

    pub(crate) fn reserve(&self, request: Option<(&str, &str)>) -> Result<String> {
        let mut slot = self.0.lock().map_err(|_| "unavailable")?;
        if slot
            .operation
            .as_ref()
            .is_some_and(|op| op.running.is_some())
        {
            return Err("busy");
        }
        let request = match request {
            Some((session, id)) => {
                if slot.account.as_ref().is_none_or(|a| a.id != session) {
                    return Err("disconnected");
                }
                if !(7..=43).contains(&id.len())
                    || !id.bytes().all(|b| b.is_ascii_digit() || b == b'-')
                {
                    return Err("invalid_selection");
                }
                Some(id.to_owned())
            }
            None if slot.account.is_some() => return Err("busy"),
            None => None,
        };
        let attempt = Uuid::new_v4().to_string();
        slot.operation = Some(Operation {
            attempt: attempt.clone(),
            request,
            running: None,
        });
        Ok(attempt)
    }

    pub(super) fn begin(&self, attempt: &str, request: Option<(&str, &str)>) -> Result<Job> {
        let mut slot = self.0.lock().map_err(|_| "unavailable")?;
        if let Some((session, _)) = request
            && slot.account.as_ref().is_none_or(|a| a.id != session)
        {
            return Err("disconnected");
        }
        let op = slot.operation.as_mut().ok_or("cancelled")?;
        if op.attempt != attempt
            || op.request.as_deref() != request.map(|(_, id)| id)
            || op.running.is_some()
        {
            return Err("cancelled");
        }
        let cancelled = Arc::new(AtomicBool::new(false));
        op.running = Some(cancelled.clone());
        Ok(Job {
            connection: self.clone(),
            cancelled,
            account: slot.account.clone(),
        })
    }
}

impl Job {
    fn current(&self, slot: &Slot) -> bool {
        slot.operation
            .as_ref()
            .and_then(|op| op.running.as_ref())
            .is_some_and(|flag| Arc::ptr_eq(flag, &self.cancelled))
    }

    pub(super) fn checked<T>(&self, result: Result<T>) -> Result<T> {
        if matches!(
            result,
            Err("invalid_key" | "disconnected" | "cli_auth" | "cli_unavailable")
        ) {
            let mut slot = self.connection.0.lock().map_err(|_| "unavailable")?;
            if self.current(&slot) {
                slot.disconnect();
                return result;
            }
        }
        if matches!(result, Err("limit"))
            && let Some(account) = &self.account
        {
            let mut state = account.state.lock().map_err(|_| "unavailable")?;
            if !self.cancelled.load(Ordering::Acquire) {
                state.clear_evidence(&account.expected);
            }
        }
        if self.cancelled.load(Ordering::Acquire) {
            return Err("cancelled");
        }
        result
    }

    pub fn connect(
        self,
        key: Zeroizing<String>,
        fetch: impl FnOnce(&Account, &AtomicBool) -> Result<Evidence>,
    ) -> Result<Status> {
        self.install(|flag| Account::connect(key, flag, fetch))
    }

    pub(super) fn install(
        self,
        create: impl FnOnce(&AtomicBool) -> Result<Account>,
    ) -> Result<Status> {
        if self.cancelled.load(Ordering::Acquire) {
            return Err("cancelled");
        }
        let account = create(&self.cancelled);
        let mut slot = self.connection.0.lock().map_err(|_| "unavailable")?;
        if !self.current(&slot) || self.cancelled.load(Ordering::Acquire) {
            return Err("cancelled");
        }
        slot.account = Some(Arc::new(account?));
        slot.connected_by = slot.operation.as_ref().map(|op| op.attempt.clone());
        Ok(slot.status())
    }
}

impl Drop for Job {
    fn drop(&mut self) {
        let mut slot = self.connection.0.lock().unwrap_or_else(|e| e.into_inner());
        if self.current(&slot) {
            if let Some(account) = &self.account {
                account.end_selection();
            }
            slot.operation = None;
        }
    }
}
