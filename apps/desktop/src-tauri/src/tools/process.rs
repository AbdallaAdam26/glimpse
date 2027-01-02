//! Finding programs and running them for a short while.

use std::{
    collections::HashSet,
    env,
    ffi::OsString,
    io::{self, Error, Read, Write},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::OnceLock,
    thread,
    time::{Duration, Instant},
};

/// Starts a program in its own session, so ending it also ends what it started.
#[cfg(unix)]
pub fn detach(command: &mut Command) {
    use std::os::unix::process::CommandExt;
    // SAFETY: setsid is safe to call between fork and exec.
    unsafe {
        command.pre_exec(|| {
            let _ = rustix::process::setsid();
            Ok(())
        });
    }
}

#[cfg(windows)]
pub fn detach(command: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW);
}

/// Ends what is left of a session that started with [`detach`].
#[cfg(unix)]
fn end_session(id: u32) {
    if let Some(pid) = rustix::process::Pid::from_raw(id as i32) {
        let _ = rustix::process::kill_process_group(pid, rustix::process::Signal::KILL);
    }
}

/// Windows has no sessions to end, so this follows who started whom while the first one still runs.
#[cfg(windows)]
fn end_session(id: u32) {
    let mut command = Command::new("taskkill");
    command.args(["/F", "/T", "/PID", &id.to_string()]);
    command.stdout(Stdio::null()).stderr(Stdio::null());
    detach(&mut command);
    let _ = command.status();
}

/// Ends a program from [`detach`] and everything in its session.
pub fn end(child: &mut Child) {
    if matches!(child.try_wait(), Ok(None)) {
        end_session(child.id());
    }
    let _ = child.kill();
    let _ = child.wait();
}

fn wait(child: &mut Child, limit: Duration) -> io::Result<Option<std::process::ExitStatus>> {
    let deadline = Instant::now() + limit;
    loop {
        if let Some(status) = child.try_wait()? {
            return Ok(Some(status));
        }
        if Instant::now() >= deadline {
            end(child);
            return Ok(None);
        }
        thread::sleep(Duration::from_millis(5));
    }
}

/// Apps opened from the Dock get a bare list of folders, so this asks the reader's shell for the real one.
#[cfg(unix)]
fn shell_path() -> Option<OsString> {
    use std::os::unix::ffi::OsStringExt;
    let mut command = Command::new(shell());
    command
        .args(["-l", "-i", "-c", r#"printf '\0%s\0' "$PATH""#])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    detach(&mut command);
    let mut child = command.spawn().ok()?;
    let mut stdout = child.stdout.take()?;
    let reader = thread::spawn(move || {
        let mut bytes = Vec::new();
        let _ = stdout.read_to_end(&mut bytes);
        bytes
    });
    wait(&mut child, Duration::from_secs(5)).ok()??;
    let bytes = reader.join().ok()?;
    let path = bytes.split(|byte| *byte == 0).nth(1)?;
    (!path.is_empty()).then(|| OsString::from_vec(path.to_vec()))
}

#[cfg(windows)]
fn shell_path() -> Option<OsString> {
    None
}

#[cfg(unix)]
pub fn shell() -> PathBuf {
    env::var_os("SHELL")
        .map(PathBuf::from)
        .filter(|shell| shell.is_absolute() && shell.is_file())
        .unwrap_or_else(|| "/bin/sh".into())
}

/// Folders where programs are looked for.
pub fn search_path() -> &'static OsString {
    static PATH: OnceLock<OsString> = OnceLock::new();
    PATH.get_or_init(|| {
        let mut folders: Vec<PathBuf> = [shell_path(), env::var_os("PATH")]
            .iter()
            .flatten()
            .flat_map(env::split_paths)
            .collect();
        folders.extend(["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"].map(Into::into));
        if let Some(home) = env::home_dir() {
            folders.extend([".cargo/bin", "go/bin", ".local/bin"].map(|part| home.join(part)));
        }
        let mut seen = HashSet::new();
        // A relative folder would mean running whatever the open folder holds.
        folders.retain(|folder| folder.is_absolute() && seen.insert(folder.clone()));
        env::join_paths(folders).unwrap_or_default()
    })
}

fn runnable(path: &Path) -> bool {
    let Ok(meta) = path.metadata() else {
        return false;
    };
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        meta.is_file() && meta.permissions().mode() & 0o111 != 0
    }
    #[cfg(windows)]
    meta.is_file()
}

/// Looks in the project's own folders first, then where the shell would.
pub fn find(name: &str, first: &[PathBuf]) -> Option<PathBuf> {
    let names: Vec<String> = if cfg!(windows) {
        ["exe", "cmd", "bat"]
            .map(|end| format!("{name}.{end}"))
            .into()
    } else {
        vec![name.to_owned()]
    };
    first
        .iter()
        .cloned()
        .chain(env::split_paths(search_path()))
        .flat_map(|folder| names.iter().map(move |name| folder.join(name)))
        .find(|path| runnable(path))
}

pub fn command(program: &Path, folder: &Path) -> Command {
    let mut command = Command::new(program);
    command.current_dir(folder).env("PATH", search_path());
    detach(&mut command);
    command
}

pub struct Output {
    pub ok: bool,
    pub out: Vec<u8>,
    pub problem: String,
}

/// Runs a program to its end, feeding it `input`.
pub fn run(command: &mut Command, input: &[u8], time: Duration, limit: u64) -> io::Result<Output> {
    let mut child = command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;
    let pipe = |missing| move || Error::other(missing);
    let mut stdin = child.stdin.take().ok_or_else(pipe("No input."))?;
    let stdout = child.stdout.take().ok_or_else(pipe("No output."))?;
    let stderr = child.stderr.take().ok_or_else(pipe("No output."))?;
    thread::scope(|scope| {
        scope.spawn(move || {
            let _ = stdin.write_all(input);
        });
        let read = |source: Box<dyn Read + Send>, limit: u64| {
            move || {
                let (mut bytes, mut source) = (Vec::new(), source);
                let _ = source.by_ref().take(limit + 1).read_to_end(&mut bytes);
                // The rest is thrown away, so the program never waits for a reader.
                let _ = io::copy(&mut source, &mut io::sink());
                bytes
            }
        };
        let out = scope.spawn(read(Box::new(stdout), limit));
        let problem = scope.spawn(read(Box::new(stderr), 16 * 1024));
        let status = wait(&mut child, time)?;
        // Anything it left running could hold the output open for good.
        #[cfg(unix)]
        end_session(child.id());
        let out = out.join().unwrap_or_default();
        let problem = problem.join().unwrap_or_default();
        let Some(status) = status else {
            return Err(Error::other("It took too long, so Glimpse stopped it."));
        };
        if out.len() as u64 > limit {
            return Err(Error::other("There was too much to show."));
        }
        Ok(Output {
            ok: status.success(),
            out,
            problem: String::from_utf8_lossy(&problem).trim().to_owned(),
        })
    })
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    fn sh(script: &str) -> Command {
        let mut sh = command(Path::new("/bin/sh"), Path::new("/"));
        sh.args(["-c", script]);
        sh
    }

    #[test]
    fn programs_get_input_and_report_how_they_ended() {
        let time = Duration::from_secs(5);
        let output = run(&mut sh("tr a-z A-Z"), b"hello", time, 100).unwrap();
        assert!(output.ok);
        assert_eq!(output.out, b"HELLO");
        let output = run(&mut sh("echo nope >&2; exit 3"), b"", time, 100).unwrap();
        assert!(!output.ok);
        assert_eq!(output.problem, "nope");
    }

    #[test]
    fn slow_and_noisy_programs_are_stopped() {
        let began = Instant::now();
        // The sleeping child holds the output open, so it has to end as well.
        assert!(
            run(
                &mut sh("sleep 20 & sleep 20"),
                b"",
                Duration::from_millis(80),
                100
            )
            .is_err()
        );
        assert!(began.elapsed() < Duration::from_secs(5));
        assert!(
            run(
                &mut sh("yes | head -c 300000"),
                b"",
                Duration::from_secs(5),
                1000
            )
            .is_err()
        );
    }

    #[test]
    fn the_projects_own_programs_come_first() {
        use std::os::unix::fs::PermissionsExt;
        let temp = tempfile::tempdir().unwrap();
        let own = temp.path().join("sh");
        std::fs::write(&own, "").unwrap();
        let first = [temp.path().to_owned()];
        assert_ne!(find("sh", &first), Some(own.clone()));
        std::fs::set_permissions(&own, std::fs::Permissions::from_mode(0o755)).unwrap();
        assert_eq!(find("sh", &first), Some(own));
        assert!(find("no-such-program-here", &first).is_none());
    }
}
