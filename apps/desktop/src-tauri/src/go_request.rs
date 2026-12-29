use crate::{files::Session, workspace::commands::WorkspaceState};
use glimpse::{
    consent::Consent,
    go_gate::{self, Current, Pending},
    providers::{Selection, go},
};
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
    fn verified<T>(
        &self,
        action: impl FnOnce(&Session, &State) -> Result<T, Error>,
    ) -> Result<T, Error> {
        let files = self.files.try_lock().map_err(|_| Error::Unavailable)?;
        let workspace = self.workspace.read().map_err(|_| Error::Unavailable)?;
        workspace
            .verify_explanation(self.id, self.path, self.relative, &files)
            .map_err(|_| Error::Workspace)?;
        let state = self.state.try_lock().map_err(|_| Error::Unavailable)?;
        action(&files, &state)
    }

    pub fn prepare(
        self,
        expected: &go::SessionId,
        selection: Selection<'a>,
        now_ms: u64,
    ) -> Result<Request<'a>, Error> {
        let (generation, body, pending) = self.verified(|files, state| {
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
            let (body, pending) =
                go_gate::prepare(state.current(self.id), expected, lease, selection, now_ms)?;
            Ok((files.generation(), body, pending))
        })?;
        Ok(Request {
            review: self,
            generation,
            expected: expected.clone(),
            pending,
            body,
            cancelled: Arc::default(),
        })
    }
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
    expected: go::SessionId,
    pending: Pending<'a>,
    body: String,
    cancelled: Arc<AtomicBool>,
}

#[derive(Clone)]
pub struct Cancellation(Arc<AtomicBool>);

impl Cancellation {
    pub fn cancel(&self) {
        self.0.store(true, Ordering::Release);
    }
}

impl Request<'_> {
    pub fn cancellation(&self) -> Cancellation {
        Cancellation(self.cancelled.clone())
    }

    pub fn execute<'s, E>(
        self,
        selection: impl Fn() -> Option<Selection<'s>>,
        now: impl Fn() -> u64,
        transport: impl FnOnce(&go::SessionId, &str, &AtomicBool) -> Result<(u16, Vec<u8>), E>,
    ) -> Result<String, Error> {
        let live = |generation| {
            if self.cancelled.load(Ordering::Acquire) {
                return Err(Error::Cancelled);
            }
            if generation != self.generation {
                return Err(Error::Workspace);
            }
            selection().ok_or(Error::Gate(go_gate::Error::StaleSelection))
        };
        self.review.verified(|files, state| {
            self.pending.recheck(
                state.current(self.review.id),
                &live(files.generation())?,
                now(),
            )?;
            Ok(())
        })?;
        if self.cancelled.load(Ordering::Acquire) {
            return Err(Error::Cancelled);
        }
        let response = transport(&self.expected, &self.body, &self.cancelled);
        self.review.verified(|files, state| {
            let selected = live(files.generation())?;
            let (status, bytes) = response.map_err(|_| Error::Transport)?;
            let answer = self.pending.accept(
                state.current(self.review.id),
                selected,
                now(),
                status,
                &bytes,
            )?;
            if self.cancelled.load(Ordering::Acquire) {
                return Err(Error::Cancelled);
            }
            Ok(answer)
        })
    }
}
