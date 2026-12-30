#[cfg(test)]
pub(crate) use {account::Account, approval::Approval};

mod account;
mod approval;
pub(crate) mod cli;
mod connection;
pub(crate) mod ipc;
pub(crate) use connection::Connection;

use crate::{
    files::{Session, disk::DiskRead},
    workspace::commands::WorkspaceState,
};
use glimpse::{
    consent::Consent,
    go_gate::{self, Client, Current, Dispatch, Pending, Reply, TransportFailure},
    providers::{Selection, go},
};
use glimpse_core::SOURCE_LIMIT;
use same_file::Handle;
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
};

#[derive(Debug, PartialEq, Eq)]
pub enum Error {
    Workspace,
    Unavailable,
    Cancelled,
    Transport,
    Gate(go_gate::Error),
}

impl From<go_gate::Error> for Error {
    fn from(value: go_gate::Error) -> Self {
        Self::Gate(value)
    }
}

pub struct State {
    pub consent: Consent,
    pub policy: go::Policy,
    pub session: go::Session,
    pub access: go::BoundAccess,
    pub usage: Option<go::BoundUsage>,
    pub catalog: Option<go::BoundCatalog>,
}

impl State {
    fn current<'a>(&'a self, id: &'a str) -> Current<'a> {
        Current {
            verified_workspace_id: id,
            consent: &self.consent,
            policy: self.policy,
            session: &self.session,
            access: &self.access,
            usage: self.usage.as_ref(),
            catalog: self.catalog.as_ref(),
        }
    }
}

pub struct Review<'a> {
    pub workspace: &'a WorkspaceState,
    pub files: &'a Mutex<Session>,
    pub state: &'a Mutex<State>,
    pub id: &'a str,
    pub path: &'a str,
    pub relative: &'a str,
}

impl<'a> Review<'a> {
    pub(crate) fn verified<T>(
        &self,
        cancelled: &AtomicBool,
        read: impl FnOnce(Handle, u64) -> std::io::Result<DiskRead>,
        action: impl FnOnce(&Session, &State) -> Result<T, Error>,
    ) -> Result<T, Error> {
        let acquire = || {
            check_cancelled(cancelled)?;
            let files = self.files.try_lock().map_err(|_| Error::Unavailable)?;
            let workspace = self.workspace.read().map_err(|_| Error::Unavailable)?;
            let handle = workspace
                .verify_explanation(self.id, self.path, self.relative, &files)
                .map_err(|_| Error::Workspace)?;
            Ok::<_, Error>((files, workspace, handle))
        };
        let (generation, handle) = {
            let (files, _workspace, handle) = acquire()?;
            (files.generation(), handle)
        };
        check_cancelled(cancelled)?;
        let snapshot = read(handle, SOURCE_LIMIT);
        check_cancelled(cancelled)?;
        let snapshot = snapshot.map_err(|_| Error::Workspace)?;
        let (files, _workspace, current) = acquire()?;
        let (_, disk) = snapshot.verify(current).map_err(|_| Error::Workspace)?;
        if files.generation() != generation || files.opened_text() != Some(disk.as_str()) {
            return Err(Error::Workspace);
        }
        check_cancelled(cancelled)?;
        let state = self.state.try_lock().map_err(|_| Error::Unavailable)?;
        action(&files, &state)
    }

    pub fn prepare(
        self,
        expected: &go::SessionId,
        selection: Selection<'a>,
        now_ms: u64,
    ) -> Result<Request<'a>, Error> {
        self.prepare_with(expected, selection, now_ms, Arc::default())
    }

    fn prepare_with(
        self,
        expected: &go::SessionId,
        selection: Selection<'a>,
        now_ms: u64,
        cancelled: Arc<AtomicBool>,
    ) -> Result<Request<'a>, Error> {
        let (generation, pending) = self.verified(&cancelled, DiskRead::read, |files, state| {
            if !files
                .opened_text()
                .is_some_and(|text| contains_selection(text, &selection))
            {
                return Err(Error::Gate(go_gate::Error::StaleSelection));
            }
            let scope = go_gate::scope(self.id).ok_or(Error::Workspace)?;
            let lease = state
                .consent
                .lease(&scope)
                .ok_or(go_gate::Error::Blocked(go::Block::ConsentRequired))?;
            let pending =
                Pending::prepare(state.current(self.id), expected, lease, selection, now_ms)?;
            Ok((files.generation(), pending))
        })?;
        Ok(Request {
            review: self,
            generation,
            pending,
            cancelled,
        })
    }
}

fn check_cancelled(cancelled: &AtomicBool) -> Result<(), Error> {
    if cancelled.load(Ordering::Acquire) {
        return Err(Error::Cancelled);
    }
    Ok(())
}

fn contains_selection(text: &str, selection: &Selection<'_>) -> bool {
    let Ok(start) = usize::try_from(selection.from) else {
        return false;
    };
    if start > text.len() || selection.source.len() > text.len() {
        return false;
    }
    let mut raw = text.encode_utf16().peekable();
    let mut units = std::iter::from_fn(|| match raw.next()? {
        13 => {
            raw.next_if_eq(&10);
            Some(10)
        }
        unit => Some(unit),
    });
    let mut line = 1;
    for _ in 0..start {
        match units.next() {
            None => return false,
            Some(10) => line += 1,
            _ => (),
        }
    }
    line == selection.first_line
        && selection
            .source
            .encode_utf16()
            .all(|unit| units.next() == Some(unit))
}

pub struct Request<'a> {
    review: Review<'a>,
    generation: u64,
    pending: Pending<'a>,
    cancelled: Arc<AtomicBool>,
}

#[derive(Clone)]
pub struct Cancellation(Arc<AtomicBool>);

impl Cancellation {
    pub fn cancel(&self) {
        self.0.store(true, Ordering::Release);
    }
}

impl<'a> Request<'a> {
    pub fn cancellation(&self) -> Cancellation {
        Cancellation(self.cancelled.clone())
    }

    pub fn execute_http<'s>(
        self,
        selection: impl Fn() -> Option<Selection<'s>>,
        now: impl Fn() -> u64,
        client: Client<'_>,
    ) -> Result<String, Error> {
        self.run(selection, now, |dispatch, cancelled| {
            dispatch.send(client, cancelled)
        })
    }

    #[cfg(test)]
    pub(crate) fn execute<'s, E>(
        self,
        selection: impl Fn() -> Option<Selection<'s>>,
        now: impl Fn() -> u64,
        transport: impl FnOnce(&go::SessionId, &str, &AtomicBool) -> Result<(u16, Vec<u8>), E>,
    ) -> Result<String, Error> {
        self.run(selection, now, |dispatch, cancelled| {
            dispatch.send_with(cancelled, transport)
        })
    }

    fn run<'s>(
        self,
        selection: impl Fn() -> Option<Selection<'s>>,
        now: impl Fn() -> u64,
        send: impl FnOnce(Dispatch<'a>, &AtomicBool) -> Result<Reply<'a>, TransportFailure>,
    ) -> Result<String, Error> {
        let live = |generation| {
            check_cancelled(&self.cancelled)?;
            if generation != self.generation {
                return Err(Error::Workspace);
            }
            selection().ok_or(Error::Gate(go_gate::Error::StaleSelection))
        };
        let dispatch = self
            .review
            .verified(&self.cancelled, DiskRead::read, |files, state| {
                Ok(self.pending.authorize(
                    state.current(self.review.id),
                    &live(files.generation())?,
                    now(),
                )?)
            })?;
        let response = send(dispatch, &self.cancelled).map_err(|failure| match failure {
            TransportFailure::Cancelled if !self.cancelled.load(Ordering::Acquire) => {
                Error::Gate(go_gate::Error::Blocked(go::Block::ConsentRequired))
            }
            TransportFailure::Cancelled => Error::Cancelled,
            TransportFailure::Permission => {
                Error::Gate(go_gate::Error::Blocked(go::Block::PermissionRequired))
            }
            TransportFailure::Limit => {
                Error::Gate(go_gate::Error::Blocked(go::Block::LimitReached))
            }
            TransportFailure::Unavailable => Error::Transport,
        })?;
        self.review
            .verified(&self.cancelled, DiskRead::read, |files, state| {
                let selected = live(files.generation())?;
                let answer = response.accept(state.current(self.review.id), selected, now())?;
                check_cancelled(&self.cancelled)?;
                Ok(answer)
            })
    }
}
