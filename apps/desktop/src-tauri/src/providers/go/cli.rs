use crate::{consent::Lease, providers::Selection};
use std::sync::atomic::{AtomicBool, Ordering};

#[cfg(unix)]
mod command;
#[cfg(unix)]
mod executable;
#[cfg(unix)]
mod process;
#[cfg(unix)]
mod response;
#[cfg(all(test, unix))]
mod tests;

#[derive(Debug, Clone, Copy, Eq, PartialEq)]
pub enum Error {
    Unavailable,
    Auth,
    Limit,
    Cancelled,
    Failed,
}

pub struct Adapter {
    #[cfg(unix)]
    executable: executable::Executable,
    #[cfg(not(unix))]
    _unsupported: (),
}

impl Adapter {
    pub fn discover() -> Result<Self, Error> {
        #[cfg(unix)]
        return Ok(Self {
            executable: executable::Executable::discover()?,
        });
        #[cfg(not(unix))]
        Err(Error::Unavailable)
    }

    pub fn send(
        &self,
        selection: &Selection<'_>,
        cancelled: &AtomicBool,
        lease: &Lease,
    ) -> Result<String, Error> {
        let check = || {
            if cancelled.load(Ordering::Acquire) || lease.is_cancelled() {
                Err(Error::Cancelled)
            } else {
                Ok(())
            }
        };
        check()?;
        if !selection.valid() {
            return Err(Error::Failed);
        }
        #[cfg(unix)]
        {
            let run = command::Run::prepare(&self.executable, selection)?;
            let result = process::execute(run.command, run.input.as_bytes(), &check);
            check()?;
            let (success, bytes) = result?;
            let candidate = response::candidate(&bytes, success, selection);
            check()?;
            candidate
        }
        #[cfg(not(unix))]
        Err(Error::Unavailable)
    }
}
