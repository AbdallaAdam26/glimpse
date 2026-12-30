use super::ResultOf;
use rustix::fs::{OFlags, fcntl_setfl};
use std::{
    io::{ErrorKind, Read},
    path::Path,
    process::{Child, Command, Stdio},
    thread,
    time::{Duration, Instant},
};

pub(super) const FAILED: &str =
    "Could not read local Git history. Check the repository and system Git version.";
pub(super) const LARGE: &str = "The Git version is too large to compare.";
const TIMEOUT: &str = "Local Git took too long. Try again.";

pub(super) struct Git<'a> {
    pub root: &'a Path,
    pub deadline: Instant,
}

impl Git<'_> {
    fn command(&self) -> Command {
        let mut git = Command::new("/usr/bin/git");
        git.current_dir(self.root)
            .env_clear()
            .env("PATH", "/usr/bin:/bin")
            .env("HOME", "/dev/null")
            .env("GIT_CONFIG_NOSYSTEM", "1")
            .env("GIT_CONFIG_GLOBAL", "/dev/null")
            .env("GIT_ATTR_NOSYSTEM", "1")
            .env("GIT_OPTIONAL_LOCKS", "0")
            .env("GIT_TERMINAL_PROMPT", "0")
            .env("GIT_ALLOW_PROTOCOL", "")
            .env("GIT_LITERAL_PATHSPECS", "1")
            .env("GIT_DIR", ".git")
            .env("GIT_WORK_TREE", ".")
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .args([
                "--no-pager",
                "--no-replace-objects",
                "--no-lazy-fetch",
                "-c",
                "core.fsmonitor=false",
                "-c",
                "core.hooksPath=/dev/null",
                "-c",
                "protocol.allow=never",
                "-c",
                "core.precomposeUnicode=false",
            ]);
        git
    }

    pub(super) fn run(&self, args: &[&str], limit: usize) -> ResultOf<Option<Vec<u8>>> {
        if Instant::now() >= self.deadline {
            return Err(TIMEOUT);
        }
        let mut child = self.command().args(args).spawn().map_err(|_| FAILED)?;
        let result = collect(&mut child, self.deadline, limit);
        if result.is_err() {
            let _ = child.kill();
            let _ = child.wait();
        }
        result
    }
}

fn collect(child: &mut Child, deadline: Instant, limit: usize) -> ResultOf<Option<Vec<u8>>> {
    let mut pipe = child.stdout.take().ok_or(FAILED)?;
    fcntl_setfl(&pipe, OFlags::NONBLOCK).map_err(|_| FAILED)?;
    let mut output = Vec::new();
    let mut block = [0; 8192];
    while Instant::now() < deadline {
        match pipe.read(&mut block) {
            Ok(0) => {
                if let Some(status) = child.try_wait().map_err(|_| FAILED)? {
                    return match status.code() {
                        Some(0) => Ok(Some(output)),
                        Some(1) if output.is_empty() => Ok(None),
                        _ => Err(FAILED),
                    };
                }
            }
            Ok(n) => {
                if output.len() + n > limit {
                    return Err(LARGE);
                }
                output.extend_from_slice(&block[..n]);
                continue;
            }
            Err(e) if e.kind() == ErrorKind::WouldBlock => {}
            Err(_) => return Err(FAILED),
        }
        thread::sleep(Duration::from_millis(4));
    }
    Err(TIMEOUT)
}
