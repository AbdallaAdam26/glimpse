//! Real terminals, running the reader's own shell in the open folder.

use super::{blocking, process, trusted};
use std::{
    collections::HashMap,
    fs::File,
    io::{self, Error, Read, Write},
    os::{fd::OwnedFd, unix::process::CommandExt},
    path::Path,
    process::{Child, Command},
    sync::{Arc, Condvar, Mutex},
    thread,
    time::Duration,
};
use tauri::{
    AppHandle, Manager,
    ipc::{Channel, InvokeResponseBody},
};

const TERMINAL_LIMIT: usize = 12;
/// How much may be on its way to the page before the program has to wait.
const AHEAD: usize = 512 * 1024;

#[derive(Default)]
struct Flow {
    ahead: Mutex<(usize, bool)>,
    moved: Condvar,
}

impl Flow {
    /// Waits for room, and answers whether anyone is still reading.
    fn add(&self, count: usize) -> bool {
        let Ok(mut state) = self.ahead.lock() else {
            return false;
        };
        while state.0 >= AHEAD && !state.1 {
            let Ok(next) = self.moved.wait(state) else {
                return false;
            };
            state = next;
        }
        state.0 += count;
        !state.1
    }

    fn change(&self, action: impl FnOnce(&mut (usize, bool))) {
        if let Ok(mut state) = self.ahead.lock() {
            action(&mut state);
        }
        self.moved.notify_all();
    }
}

struct Terminal {
    screen: File,
    child: Child,
    flow: Arc<Flow>,
}

impl Terminal {
    /// Hangs up first, as closing a real terminal does, and then makes sure.
    /// A program can't finish while its last words wait on a screen that is still open.
    fn end(self) {
        let Self {
            screen,
            mut child,
            flow,
        } = self;
        flow.change(|state| state.1 = true);
        hang_up(&screen, child.id());
        drop(screen);
        for _ in 0..50 {
            if !matches!(child.try_wait(), Ok(None)) {
                break;
            }
            thread::sleep(Duration::from_millis(10));
        }
        process::end(&mut child);
    }
}

/// Tells the shell and whatever is in front that the terminal is gone. Shells pass it on to jobs in the background.
/// Dropping the screen isn't enough, because the thread that reads it still holds it.
fn hang_up(screen: &File, shell: u32) {
    use std::os::fd::AsRawFd;
    // SAFETY: the screen is open, and the shell hasn't been waited for, so its number is still its own.
    unsafe {
        let front = libc::tcgetpgrp(screen.as_raw_fd());
        libc::kill(shell as i32, libc::SIGHUP);
        if front > 1 && front != shell as i32 {
            libc::killpg(front, libc::SIGHUP);
        }
    }
}

#[derive(Default)]
struct Running {
    next: u32,
    terminals: HashMap<u32, Terminal>,
}

#[derive(Default)]
pub struct Terminals(Arc<Mutex<Running>>);

fn size(columns: u16, rows: u16) -> libc::winsize {
    libc::winsize {
        ws_row: rows.clamp(2, 1000),
        ws_col: columns.clamp(2, 1000),
        ws_xpixel: 0,
        ws_ypixel: 0,
    }
}

fn open_pair(size: &mut libc::winsize) -> io::Result<(OwnedFd, OwnedFd)> {
    use std::os::fd::FromRawFd;
    let (mut screen, mut inside) = (-1, -1);
    // SAFETY: both numbers are ours to fill, and the other pointers may be empty or outlive the call.
    let pair = unsafe {
        if libc::openpty(
            &mut screen,
            &mut inside,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            size,
        ) != 0
        {
            return Err(Error::last_os_error());
        }
        (OwnedFd::from_raw_fd(screen), OwnedFd::from_raw_fd(inside))
    };
    for end in [&pair.0, &pair.1] {
        rustix::io::fcntl_setfd(end, rustix::io::FdFlags::CLOEXEC)?;
    }
    Ok(pair)
}

impl Terminals {
    fn open(
        &self,
        mut command: Command,
        mut size: libc::winsize,
        show: impl Fn(Vec<u8>) + Send + 'static,
        done: impl FnOnce() + Send + 'static,
    ) -> io::Result<u32> {
        let mut running = self.0.lock().map_err(|_| Error::other("Unavailable."))?;
        if running.terminals.len() >= TERMINAL_LIMIT {
            return Err(Error::other("Close a terminal first."));
        }
        let (screen, inside) = open_pair(&mut size)?;
        command
            .stdin(inside.try_clone()?)
            .stdout(inside.try_clone()?)
            .stderr(inside);
        // SAFETY: both calls are safe between fork and exec.
        unsafe {
            command.pre_exec(|| {
                rustix::process::setsid()?;
                rustix::process::ioctl_tiocsctty(rustix::stdio::stdin())?;
                Ok(())
            });
        }
        let child = command.spawn()?;
        // The command still holds the inside open, and the end is only seen once nobody does.
        drop(command);
        let screen = File::from(screen);
        let mut source = screen.try_clone()?;
        let flow = Arc::new(Flow::default());
        running.next += 1;
        let id = running.next;
        let terminal = Terminal {
            screen,
            child,
            flow: Arc::clone(&flow),
        };
        running.terminals.insert(id, terminal);
        drop(running);
        let state = Arc::clone(&self.0);
        thread::spawn(move || {
            let mut part = vec![0; 32 * 1024];
            loop {
                match source.read(&mut part) {
                    Ok(0) => break,
                    Ok(count) => {
                        if !flow.add(count) {
                            break;
                        }
                        show(part[..count].to_vec());
                    }
                    Err(error) if error.kind() == io::ErrorKind::Interrupted => (),
                    Err(_) => break,
                }
            }
            let left = state
                .lock()
                .ok()
                .and_then(|mut it| it.terminals.remove(&id));
            if let Some(terminal) = left {
                terminal.end();
            }
            done();
        });
        Ok(id)
    }

    fn with<T>(&self, id: u32, action: impl FnOnce(&Terminal) -> io::Result<T>) -> io::Result<T> {
        let running = self.0.lock().map_err(|_| Error::other("Unavailable."))?;
        let terminal = running.terminals.get(&id);
        action(terminal.ok_or_else(|| Error::other("The terminal closed."))?)
    }

    fn close(&self, id: u32) {
        let terminal = self
            .0
            .lock()
            .ok()
            .and_then(|mut it| it.terminals.remove(&id));
        if let Some(terminal) = terminal {
            terminal.end();
        }
    }

    pub fn stop_all(&self) {
        let terminals = self
            .0
            .lock()
            .map(|mut running| std::mem::take(&mut running.terminals))
            .unwrap_or_default();
        for terminal in terminals.into_values() {
            terminal.end();
        }
    }
}

fn shell(folder: &Path) -> Command {
    let mut command = Command::new(process::shell());
    command
        .arg("-l")
        .current_dir(folder)
        .env("TERM", "xterm-256color")
        .env("COLORTERM", "truecolor")
        .env("TERM_PROGRAM", "Glimpse");
    // Apps opened from the Dock have no language set, and then accents and emoji come out wrong.
    if ["LC_ALL", "LC_CTYPE", "LANG"]
        .iter()
        .all(|name| std::env::var_os(name).is_none())
    {
        command.env("LANG", "en_US.UTF-8");
    }
    command
}

#[tauri::command]
pub async fn open_terminal(
    app: AppHandle,
    id: String,
    columns: u16,
    rows: u16,
    output: Channel<InvokeResponseBody>,
    done: Channel<()>,
) -> Result<u32, String> {
    blocking(app, move |app| {
        let root = trusted(app, &id)?;
        app.state::<Terminals>().open(
            shell(&root),
            size(columns, rows),
            move |bytes| drop(output.send(InvokeResponseBody::Raw(bytes))),
            move || drop(done.send(())),
        )
    })
    .await
}

#[tauri::command]
pub async fn write_terminal(app: AppHandle, terminal: u32, text: String) -> Result<(), String> {
    blocking(app, move |app| {
        // Writing can wait for the program to read, so nothing else is held up meanwhile.
        let mut screen = app
            .state::<Terminals>()
            .with(terminal, |terminal| terminal.screen.try_clone())?;
        screen.write_all(text.as_bytes())
    })
    .await
}

/// The page has drawn this much, so the program may go on.
#[tauri::command]
pub fn drawn_terminal(terminals: tauri::State<'_, Terminals>, terminal: u32, count: usize) {
    let _ = terminals.with(terminal, |terminal| {
        terminal
            .flow
            .change(|state| state.0 = state.0.saturating_sub(count));
        Ok(())
    });
}

fn resize(screen: &File, size: &libc::winsize) -> io::Result<()> {
    use std::os::fd::AsRawFd;
    // SAFETY: the screen is open and the size outlives the call.
    match unsafe { libc::ioctl(screen.as_raw_fd(), libc::TIOCSWINSZ, size) } {
        0 => Ok(()),
        _ => Err(Error::last_os_error()),
    }
}

#[tauri::command]
pub fn resize_terminal(
    terminals: tauri::State<'_, Terminals>,
    terminal: u32,
    columns: u16,
    rows: u16,
) -> Result<(), String> {
    terminals
        .with(terminal, |terminal| {
            resize(&terminal.screen, &size(columns, rows))
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn close_terminal(app: AppHandle, terminal: u32) -> Result<(), String> {
    blocking(app, move |app| {
        app.state::<Terminals>().close(terminal);
        Ok(())
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{sync::mpsc, time::Instant};

    fn sh(script: &str) -> Command {
        let mut sh = Command::new("/bin/sh");
        sh.args(["-c", script]);
        sh
    }

    fn start(terminals: &Terminals, script: &str) -> (u32, mpsc::Receiver<Option<Vec<u8>>>) {
        let (sender, seen) = mpsc::channel();
        let end = sender.clone();
        let id = terminals
            .open(
                sh(script),
                size(91, 30),
                move |bytes| drop(sender.send(Some(bytes))),
                move || drop(end.send(None)),
            )
            .unwrap();
        (id, seen)
    }

    fn until(seen: &mpsc::Receiver<Option<Vec<u8>>>, text: &str) -> String {
        let (mut all, began) = (String::new(), Instant::now());
        while !all.contains(text) && began.elapsed() < Duration::from_secs(5) {
            match seen.recv_timeout(Duration::from_secs(5)) {
                Ok(Some(bytes)) => all.push_str(&String::from_utf8_lossy(&bytes)),
                _ => break,
            }
        }
        assert!(all.contains(text), "{all:?}");
        all
    }

    #[test]
    fn programs_see_a_real_terminal_that_can_change_size() {
        let terminals = Terminals::default();
        let (id, seen) = start(
            &terminals,
            "test -t 0 && echo real; stty size; read x; stty size; echo got $x",
        );
        until(&seen, "30 91");
        terminals
            .with(id, |terminal| {
                resize(&terminal.screen, &size(50, 12))?;
                (&terminal.screen).write_all(b"word\r")
            })
            .unwrap();
        let rest = until(&seen, "got word");
        assert!(rest.contains("12 50"));
        assert!(
            std::iter::from_fn(|| seen.recv_timeout(Duration::from_secs(5)).ok())
                .any(|event| event.is_none())
        );
        assert!(terminals.with(id, |_| Ok(())).is_err());
    }

    #[test]
    fn closing_ends_jobs_in_the_background() {
        let terminals = Terminals::default();
        let (sender, seen) = mpsc::channel();
        let mut shell = Command::new("/bin/bash");
        shell.args(["--norc", "--noprofile", "-i"]);
        let show = move |bytes| drop(sender.send(Some(bytes)));
        let id = terminals.open(shell, size(80, 24), show, || ()).unwrap();
        terminals
            .with(id, |terminal| {
                (&terminal.screen).write_all(b"sleep 60 &\necho \"job=$!=\"\n")
            })
            .unwrap();
        // The typed line is echoed first, and has no number in it.
        let (mut all, began) = (String::new(), Instant::now());
        let job: i32 = loop {
            assert!(began.elapsed() < Duration::from_secs(10), "{all:?}");
            if let Ok(Some(bytes)) = seen.recv_timeout(Duration::from_secs(1)) {
                all.push_str(&String::from_utf8_lossy(&bytes));
            }
            let mut parts = all.split("job=").skip(1);
            if let Some(job) = parts.find_map(|part| part.split_once('=')?.0.parse().ok()) {
                break job;
            }
        };
        // SAFETY: signal 0 only asks whether the process is there.
        let running = || unsafe { libc::kill(job, 0) } == 0;
        assert!(running());
        terminals.close(id);
        let began = Instant::now();
        while running() && began.elapsed() < Duration::from_secs(5) {
            thread::sleep(Duration::from_millis(20));
        }
        assert!(!running());
    }

    #[test]
    fn a_flood_waits_for_the_page_and_closing_ends_it() {
        let terminals = Terminals::default();
        let (id, seen) = start(&terminals, "yes");
        thread::sleep(Duration::from_millis(300));
        let ahead = || {
            seen.try_iter()
                .flatten()
                .map(|bytes| bytes.len())
                .sum::<usize>()
        };
        assert!(ahead() <= AHEAD + 32 * 1024);
        thread::sleep(Duration::from_millis(50));
        assert_eq!(ahead(), 0);
        terminals.close(id);
        assert!(matches!(
            seen.recv_timeout(Duration::from_secs(5)),
            Ok(None)
        ));
    }
}
