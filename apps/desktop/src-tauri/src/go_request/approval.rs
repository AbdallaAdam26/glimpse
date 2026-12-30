use super::{
    AtomicBool, DiskRead, Dispatch, Error, Mutex, Reply, Review, Selection, Session,
    TransportFailure, WorkspaceState,
    account::{Account, Backend, Evidence, Result},
    connection::Job,
    contains_selection, go, go_gate,
};
use serde::Deserialize;

#[derive(Default, Deserialize)]
enum Route {
    #[default]
    #[serde(skip)]
    Direct,
    #[serde(rename = "cli")]
    Cli,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Approval {
    #[serde(default)]
    route: Route,
    attempt_id: String,
    session_id: String,
    id: String,
    path: String,
    relative_path: String,
    approved: bool,
    privacy_approved: bool,
    selection: Selected,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Selected {
    request_id: String,
    revision: u64,
    from: u64,
    to: u64,
    first_line: u64,
    source: String,
    complete: bool,
}

impl Approval {
    pub fn begin(&self, connection: &super::Connection) -> Result<Job> {
        if !self.approved || !self.privacy_approved {
            return Err("approval_required");
        }
        if self.selection.request_id.len() > 43 || self.selection.source.len() > 128 * 1024 {
            return Err("invalid_selection");
        }
        connection.begin(
            &self.attempt_id,
            Some((&self.session_id, &self.selection.request_id)),
        )
    }

    fn selected(&self) -> Selection<'_> {
        let s = &self.selection;
        Selection {
            request_id: &s.request_id,
            revision: s.revision,
            from: s.from,
            to: s.to,
            first_line: s.first_line,
            source: &s.source,
            complete: s.complete,
        }
    }

    pub fn run<'a>(
        &'a self,
        job: &'a Job,
        workspace: &'a WorkspaceState,
        files: &'a Mutex<Session>,
        now: impl Fn() -> u64,
        fetch: impl FnOnce(&Account, &AtomicBool) -> Result<Evidence>,
        send: impl FnOnce(
            Dispatch<'a>,
            &AtomicBool,
            super::Client<'_>,
        ) -> std::result::Result<Reply<'a>, TransportFailure>,
    ) -> Result<String> {
        let account = job.account.as_deref().ok_or("disconnected")?;
        if !self.approved || !self.privacy_approved || self.session_id != account.id {
            return Err("approval_required");
        }
        if matches!(self.route, Route::Cli) != matches!(account.backend, Backend::Cli(_)) {
            return Err("disconnected");
        }
        let review = Review {
            workspace,
            files,
            state: &account.state,
            id: &self.id,
            path: &self.path,
            relative: &self.relative_path,
        };
        let selected = self.selected();
        if go::prepare_body(&selected).is_none() {
            return Err("invalid_selection");
        }
        let generation = review
            .verified(&job.cancelled, DiskRead::read, |session, _| {
                if !session
                    .opened_text()
                    .is_some_and(|text| contains_selection(text, &selected))
                {
                    return Err(Error::Workspace);
                }
                Ok(session.generation())
            })
            .map_err(reason)?;
        let key = match &account.backend {
            Backend::Cli(runner) => {
                return job.checked(super::cli::explain(
                    &review, job, selected, generation, runner,
                ));
            }
            Backend::Direct(key) => key,
        };
        {
            let mut state = account.state.lock().map_err(|_| "unavailable")?;
            super::check_cancelled(&job.cancelled).map_err(reason)?;
            state.clear_evidence(&account.expected);
        }
        let (catalog, usage) = job.checked(fetch(account, &job.cancelled))?;
        {
            let scope = go_gate::scope(&self.id).ok_or("stale")?;
            let mut state = account.state.lock().map_err(|_| "unavailable")?;
            state.grant_selection(&scope, &job.cancelled)?;
            state.catalog = Some(catalog);
            state.usage = Some(usage);
            state.bind_access(&account.expected, go::Privacy::Approved);
        }
        let request = review
            .prepare_with(&account.expected, selected, now(), job.cancelled.clone())
            .map_err(reason)?;
        if generation != request.generation {
            return Err("stale");
        }
        let result = request.run(
            || Some(self.selected()),
            now,
            |dispatch, cancelled| {
                send(
                    dispatch,
                    cancelled,
                    super::Client::new(&account.expected, key, &self.selection.request_id),
                )
            },
        );
        job.checked(result.map_err(reason))
    }
}

pub(super) fn reason(error: Error) -> &'static str {
    use go_gate::Error as Gate;
    match error {
        Error::Cancelled => "cancelled",
        Error::Workspace | Error::Gate(Gate::StaleSelection) => "stale",
        Error::Gate(Gate::InvalidSelection) => "invalid_selection",
        Error::Gate(Gate::WrongCandidate | Gate::Message(_)) => "invalid_response",
        Error::Gate(Gate::Blocked(go::Block::LimitReached)) => "limit",
        Error::Gate(Gate::Blocked(go::Block::PermissionRequired)) => "invalid_key",
        Error::Gate(Gate::Blocked(go::Block::ConsentRequired)) => "approval_required",
        _ => "unavailable",
    }
}
