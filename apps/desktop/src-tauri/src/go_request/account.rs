use super::{Consent, Mutex, State, cli::Runner, go};
use std::sync::atomic::{AtomicBool, Ordering};
use uuid::Uuid;
use zeroize::Zeroizing;

pub(super) type Result<T> = std::result::Result<T, &'static str>;
pub(super) type Evidence = (go::BoundCatalog, go::BoundUsage);

pub(crate) struct Account {
    pub id: String,
    pub expected: go::SessionId,
    pub state: Mutex<State>,
    pub(super) backend: Backend,
}

pub(super) enum Backend {
    Direct(Zeroizing<String>),
    Cli(Box<Runner>),
}

fn fetch_error(error: go::TransportError) -> &'static str {
    use go::TransportError::*;
    match error {
        Cancelled => "cancelled",
        SessionChanged => "disconnected",
        InvalidHeader | Status(401 | 403) => "invalid_key",
        LimitReached | Status(429) => "limit",
        _ => "unavailable",
    }
}

#[test]
fn metadata_permission_failures_are_distinct_from_quota() {
    use go::TransportError::Status;
    for code in [401, 403] {
        assert_eq!(fetch_error(Status(code)), "invalid_key");
    }
    assert_eq!(
        fetch_error(go::TransportError::SessionChanged),
        "disconnected"
    );
    assert_eq!(fetch_error(Status(429)), "limit");
    assert_eq!(fetch_error(Status(503)), "unavailable");
}

impl State {
    pub(super) fn grant_selection(
        &mut self,
        scope: &glimpse::consent::Scope,
        cancelled: &AtomicBool,
    ) -> Result<()> {
        if cancelled.load(Ordering::Acquire) {
            return Err("cancelled");
        }
        if self.policy != go::Policy::SelectionOnly {
            return Err("approval_required");
        }
        self.consent.set_scope(Some(scope.clone()));
        let approval = self.consent.review().ok_or("approval_required")?;
        self.consent
            .grant(approval, scope)
            .then_some(())
            .ok_or("approval_required")
    }

    pub(super) fn bind_access(&mut self, expected: &go::SessionId, privacy: go::Privacy) {
        let facts = if self.catalog.is_some() && self.usage.is_some() {
            go::Access {
                model_request_allowed: true,
                coverage: go::Coverage::ProviderManaged,
                balance_fallback: go::BalanceFallback::ProviderManaged,
                privacy,
                ..go::Access::default()
            }
        } else {
            go::Access::default()
        };
        self.access = expected.bind_access(facts);
    }

    pub(super) fn clear_evidence(&mut self, expected: &go::SessionId) {
        self.catalog = None;
        self.usage = None;
        self.bind_access(expected, go::Privacy::Unknown);
    }
}

impl Account {
    pub(super) fn new(backend: Backend) -> Self {
        let mut session = go::Session::default();
        let expected = session.begin();
        let access = expected.bind_access(go::Access::default());
        Self {
            id: Uuid::new_v4().to_string(),
            backend,
            expected,
            state: Mutex::new(State {
                consent: Consent::default(),
                policy: go::Policy::SelectionOnly,
                session,
                access,
                usage: None,
                catalog: None,
            }),
        }
    }

    pub fn connect(
        key: Zeroizing<String>,
        cancelled: &AtomicBool,
        fetch: impl FnOnce(&Self, &AtomicBool) -> Result<Evidence>,
    ) -> Result<Self> {
        if !go::valid_key(&key) {
            return Err("invalid_key");
        }
        let mut account = Self::new(Backend::Direct(key));
        let (catalog, usage) = fetch(&account, cancelled)?;
        if cancelled.load(Ordering::Acquire) {
            return Err("cancelled");
        }
        let state = account.state.get_mut().map_err(|_| "unavailable")?;
        state.catalog = Some(catalog);
        state.usage = Some(usage);
        state.bind_access(&account.expected, go::Privacy::Unknown);
        Ok(account)
    }

    pub fn fetch(&self, cancelled: &AtomicBool) -> Result<Evidence> {
        let Backend::Direct(key) = &self.backend else {
            return Err("disconnected");
        };
        let catalog = go::fetch_catalog(&self.expected, key, cancelled).map_err(fetch_error)?;
        if cancelled.load(Ordering::Acquire) {
            return Err("cancelled");
        }
        let usage = go::fetch_usage(&self.expected, key, cancelled).map_err(fetch_error)?;
        Ok((catalog, usage))
    }

    pub fn end_selection(&self) {
        let mut state = self.state.lock().unwrap_or_else(|e| e.into_inner());
        state.consent.revoke();
        state.bind_access(&self.expected, go::Privacy::Unknown);
    }

    pub fn revoke(&self) {
        let mut state = self.state.lock().unwrap_or_else(|e| e.into_inner());
        state.session.revoke();
        state.consent.revoke();
        state.clear_evidence(&self.expected);
    }
}
