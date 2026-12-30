use super::{
    AtomicBool, Connection, DiskRead, Error, Review, Selection,
    account::{Account, Backend, Result},
    approval::reason,
    connection::{Job, Status},
    go::{
        self,
        cli::{Adapter, Error as CliError},
    },
    go_gate,
};
use glimpse::consent::Lease;
use serde::Deserialize;

pub(crate) type Runner = dyn Fn(&Selection<'_>, &AtomicBool, &Lease) -> std::result::Result<String, CliError>
    + Send
    + Sync;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ConnectCli {
    attempt_id: String,
    billing_acknowledged: bool,
    archive_acknowledged: bool,
}

impl ConnectCli {
    pub(crate) fn begin(self, connection: &Connection) -> Result<Job> {
        if !self.billing_acknowledged || !self.archive_acknowledged {
            return Err("approval_required");
        }
        connection.begin(&self.attempt_id, None)
    }
}

pub(crate) fn connect(job: Job, discover: impl FnOnce() -> Result<Box<Runner>>) -> Result<Status> {
    job.install(|_| Ok(Account::new(Backend::Cli(discover()?))))
}

pub(crate) fn discover() -> Result<Box<Runner>> {
    let adapter = Adapter::discover().map_err(cli_error)?;
    Ok(Box::new(move |selection, flag, lease| {
        adapter.send(selection, flag, lease)
    }))
}

fn cli_error(error: CliError) -> &'static str {
    match error {
        CliError::Unavailable => "cli_unavailable",
        CliError::Auth => "cli_auth",
        CliError::Limit => "limit",
        CliError::Cancelled => "cancelled",
        CliError::Failed => "unavailable",
    }
}

pub(super) fn explain(
    review: &Review<'_>,
    job: &Job,
    selection: Selection<'_>,
    generation: u64,
    runner: &Runner,
) -> Result<String> {
    let scope = go_gate::cli_scope(review.id).ok_or("stale")?;
    let lease = {
        let mut state = review.state.lock().map_err(|_| "unavailable")?;
        state.grant_selection(&scope, &job.cancelled)?;
        state.consent.lease(&scope).ok_or("approval_required")?
    };
    let verify = || {
        review
            .verified(&job.cancelled, DiskRead::read, |files, state| {
                if files.generation() != generation {
                    return Err(Error::Workspace);
                }
                if state.policy != go::Policy::SelectionOnly || !state.consent.valid(&lease, &scope)
                {
                    return Err(Error::Gate(go_gate::Error::Blocked(
                        go::Block::ConsentRequired,
                    )));
                }
                Ok(())
            })
            .map_err(reason)
    };
    verify()?;
    let candidate = runner(&selection, &job.cancelled, &lease).map_err(cli_error)?;
    verify()?;
    if !go_gate::valid_cli_candidate(&selection, &candidate) {
        return Err("invalid_response");
    }
    Ok(candidate)
}
