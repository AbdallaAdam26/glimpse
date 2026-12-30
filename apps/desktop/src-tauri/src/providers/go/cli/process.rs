use super::Error;
use rustix::{
    fs::{OFlags, fcntl_setfl},
    process::{Pid, Signal, kill_process_group},
};
use std::{
    io::{ErrorKind, Read, Write},
    os::unix::process::CommandExt,
    process::{Child, Command, Stdio},
    thread::sleep,
    time::{Duration, Instant},
};

const MAX_OUTPUT: usize = 128 * 1024;

pub(super) fn execute(
    mut command: Command,
    input: &[u8],
    check: &impl Fn() -> Result<(), Error>,
) -> Result<(bool, Vec<u8>), Error> {
    let started = Instant::now();
    command
        .process_group(0)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    check()?;
    let mut child = command.spawn().map_err(|_| Error::Unavailable)?;
    let result = exchange(&mut child, input, || {
        check()?;
        if started.elapsed() >= Duration::from_secs(120) {
            return Err(Error::Failed);
        }
        Ok(())
    });
    if result.is_err() {
        if let Some(id) = Pid::from_raw(child.id() as i32) {
            let _ = kill_process_group(id, Signal::KILL);
        }
        let _ = child.kill();
        let _ = child.wait();
    }
    result
}

fn exchange(
    child: &mut Child,
    mut input: &[u8],
    check: impl Fn() -> Result<(), Error>,
) -> Result<(bool, Vec<u8>), Error> {
    let mut stdin = child.stdin.take();
    let mut stdout = child.stdout.take().ok_or(Error::Failed)?;
    fcntl_setfl(stdin.as_ref().ok_or(Error::Failed)?, OFlags::NONBLOCK)
        .map_err(|_| Error::Failed)?;
    fcntl_setfl(&stdout, OFlags::NONBLOCK).map_err(|_| Error::Failed)?;
    let mut output = Vec::new();
    let mut buffer = [0; 8192];
    loop {
        check()?;
        if let Some(pipe) = &mut stdin {
            match pipe.write(input) {
                Ok(0) => return Err(Error::Failed),
                Ok(n) => input = &input[n..],
                Err(e) if e.kind() == ErrorKind::WouldBlock => {}
                Err(e) if e.kind() == ErrorKind::BrokenPipe => stdin = None,
                Err(_) => return Err(Error::Failed),
            }
            if input.is_empty() {
                stdin = None;
            }
        }
        match stdout.read(&mut buffer) {
            Ok(0) => {
                if let Some(status) = child.try_wait().map_err(|_| Error::Failed)? {
                    return Ok((status.success() && input.is_empty(), output));
                }
            }
            Ok(n) => {
                if output.len() + n > MAX_OUTPUT {
                    return Err(Error::Failed);
                }
                output.extend_from_slice(&buffer[..n]);
                continue;
            }
            Err(e) if e.kind() == ErrorKind::WouldBlock => {}
            Err(_) => return Err(Error::Failed),
        }
        sleep(Duration::from_millis(10));
    }
}
