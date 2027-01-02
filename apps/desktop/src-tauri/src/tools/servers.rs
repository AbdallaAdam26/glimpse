//! Language servers: one program per project that knows its types and names.
//! Glimpse passes messages along and leaves their meaning to the page.

use super::{blocking, languages, process, trusted};
use serde::Serialize;
use std::{
    collections::HashMap,
    io::{self, BufRead, BufReader, Error, Read, Write},
    process::{Child, Stdio},
    sync::{Arc, Mutex, mpsc},
    thread,
};
use tauri::{AppHandle, Manager, ipc::Channel};

const MESSAGE_LIMIT: usize = 64 * 1024 * 1024;
const SERVER_LIMIT: usize = 12;

struct Server {
    messages: mpsc::Sender<String>,
    child: Child,
}

#[derive(Default)]
struct Running {
    next: u32,
    servers: HashMap<u32, Server>,
}

#[derive(Default)]
pub struct Servers(Arc<Mutex<Running>>);

#[derive(Serialize, Clone)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Event {
    Message { text: String },
    Stopped { reason: String },
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tools {
    name: &'static str,
    /// Files with the same key share one server.
    key: String,
    /// Where the project starts.
    root: String,
    /// The open folder itself.
    folder: String,
    identifier: String,
    /// The program that was found, if there is one.
    program: Option<String>,
    install: &'static str,
}

fn read_message(source: &mut impl BufRead) -> io::Result<Option<String>> {
    let mut length = None;
    loop {
        let mut line = String::new();
        if source.by_ref().take(4096).read_line(&mut line)? == 0 {
            return Ok(None);
        }
        let line = line.trim_end();
        if line.is_empty() {
            // Some programs print a greeting before they start talking.
            let Some(length) = length else { continue };
            if length > MESSAGE_LIMIT {
                return Err(Error::other("Message too large."));
            }
            let mut body = vec![0; length];
            source.read_exact(&mut body)?;
            return String::from_utf8(body).map(Some).map_err(Error::other);
        }
        if let Some((name, value)) = line.split_once(':')
            && name.eq_ignore_ascii_case("content-length")
        {
            length = value.trim().parse().ok();
        }
    }
}

impl Servers {
    fn start(
        &self,
        mut command: std::process::Command,
        send: impl Fn(Event) + Send + 'static,
    ) -> io::Result<u32> {
        let mut running = self.0.lock().map_err(|_| Error::other("Unavailable."))?;
        if running.servers.len() >= SERVER_LIMIT {
            return Err(Error::other("Too many language tools are running."));
        }
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()?;
        let (Some(mut stdin), Some(stdout), Some(mut stderr)) =
            (child.stdin.take(), child.stdout.take(), child.stderr.take())
        else {
            process::end(&mut child);
            return Err(Error::other("Unavailable."));
        };
        let (messages, waiting) = mpsc::channel::<String>();
        thread::spawn(move || {
            for message in waiting {
                let header = format!("Content-Length: {}\r\n\r\n", message.len());
                let sent = stdin
                    .write_all(header.as_bytes())
                    .and_then(|()| stdin.write_all(message.as_bytes()))
                    .and_then(|()| stdin.flush());
                if sent.is_err() {
                    break;
                }
            }
        });
        let complaints = thread::spawn(move || {
            let mut tail = Vec::new();
            let mut part = [0; 4096];
            while let Ok(count @ 1..) = stderr.read(&mut part) {
                tail.extend_from_slice(&part[..count]);
                let extra = tail.len().saturating_sub(2048);
                tail.drain(..extra);
            }
            String::from_utf8_lossy(&tail).trim().to_owned()
        });
        running.next += 1;
        let id = running.next;
        running.servers.insert(id, Server { messages, child });
        drop(running);
        let state = Arc::clone(&self.0);
        thread::spawn(move || {
            let mut source = BufReader::new(stdout);
            while let Ok(Some(text)) = read_message(&mut source) {
                send(Event::Message { text });
            }
            let server = state.lock().ok().and_then(|mut it| it.servers.remove(&id));
            if let Some(mut server) = server {
                process::end(&mut server.child);
            }
            let reason = complaints.join().unwrap_or_default();
            send(Event::Stopped { reason });
        });
        Ok(id)
    }

    fn send(&self, id: u32, message: String) -> io::Result<()> {
        let running = self.0.lock().map_err(|_| Error::other("Unavailable."))?;
        running
            .servers
            .get(&id)
            .and_then(|server| server.messages.send(message).ok())
            .ok_or_else(|| Error::other("The language tool stopped."))
    }

    fn stop(&self, id: u32) {
        let server = self.0.lock().ok().and_then(|mut it| it.servers.remove(&id));
        if let Some(mut server) = server {
            process::end(&mut server.child);
        }
    }

    pub fn stop_all(&self) {
        let servers = self
            .0
            .lock()
            .map(|mut running| std::mem::take(&mut running.servers))
            .unwrap_or_default();
        for mut server in servers.into_values() {
            process::end(&mut server.child);
        }
    }
}

/// What understands a file, without starting it. Files nothing is known about answer with nothing.
#[tauri::command]
pub async fn language_tools(
    app: AppHandle,
    id: String,
    relative_path: String,
) -> Result<Option<Tools>, String> {
    blocking(app, move |app| {
        let root = trusted(app, &id)?;
        check(app, &id, &relative_path)?;
        let Some(language) = languages::for_file(&relative_path) else {
            return Ok(None);
        };
        let project = languages::project(&root, &relative_path, language);
        let server = languages::server(language, &root, &project);
        Ok(Some(Tools {
            name: language.name,
            key: format!("{} {}", language.name, project.display()),
            root: project.display().to_string(),
            folder: root.display().to_string(),
            identifier: languages::identifier(&relative_path),
            program: server.and_then(|(program, _)| Some(program.file_name()?.to_str()?.into())),
            install: language.install,
        }))
    })
    .await
}

/// The file has to be a real one inside the open folder, not a way out of it.
pub(super) fn check(app: &AppHandle, id: &str, relative: &str) -> io::Result<()> {
    let state = app.state::<crate::workspace::commands::WorkspaceState>();
    state.read()?.verified_file(id, relative).map(|_| ())
}

#[tauri::command]
pub async fn start_language(
    app: AppHandle,
    id: String,
    relative_path: String,
    events: Channel<Event>,
) -> Result<u32, String> {
    blocking(app, move |app| {
        let root = trusted(app, &id)?;
        check(app, &id, &relative_path)?;
        let missing = || Error::other("The language tool isn’t installed.");
        let language = languages::for_file(&relative_path).ok_or_else(missing)?;
        let project = languages::project(&root, &relative_path, language);
        let (program, args) = languages::server(language, &root, &project).ok_or_else(missing)?;
        let mut command = process::command(&program, &project);
        // The project's own Python and Node come first, so types match what really runs.
        let own = languages::own_programs(&root, &project).into_iter();
        let path = own.chain(std::env::split_paths(process::search_path()));
        command
            .args(args)
            .env("PATH", std::env::join_paths(path).map_err(Error::other)?);
        app.state::<Servers>().start(command, move |event| {
            let _ = events.send(event);
        })
    })
    .await
}

/// Not async, so messages arrive in the order they were sent.
#[tauri::command]
pub fn send_language(
    servers: tauri::State<'_, Servers>,
    server: u32,
    message: String,
) -> Result<(), String> {
    servers.send(server, message).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn stop_language(app: AppHandle, server: u32) -> Result<(), String> {
    blocking(app, move |app| {
        app.state::<Servers>().stop(server);
        Ok(())
    })
    .await
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::{path::Path, time::Duration};

    #[test]
    fn messages_are_read_by_their_length() {
        let text = "hello\n\nContent-Type: x\r\nContent-Length: 4\r\n\r\n{\"é\"";
        let mut source = text.as_bytes();
        // Lengths count bytes, so this one ends inside the text.
        assert_eq!(read_message(&mut source).unwrap(), Some("{\"é".into()));
        assert_eq!(read_message(&mut "".as_bytes()).unwrap(), None);
        let large = format!("Content-Length: {}\r\n\r\n", MESSAGE_LIMIT + 1);
        assert!(read_message(&mut large.as_bytes()).is_err());
    }

    #[test]
    fn a_server_echoes_and_says_why_it_stopped() {
        let servers = Servers::default();
        let (sender, events) = mpsc::channel();
        let sh = |script: &str| {
            let mut sh = process::command(Path::new("/bin/sh"), Path::new("/"));
            sh.args(["-c", script]);
            sh
        };
        let send = sender.clone();
        let id = servers
            .start(sh("cat"), move |event| drop(send.send(event)))
            .unwrap();
        servers.send(id, "{\"a\":1}".into()).unwrap();
        let wait = Duration::from_secs(5);
        let Event::Message { text } = events.recv_timeout(wait).unwrap() else {
            panic!("expected a message");
        };
        assert_eq!(text, "{\"a\":1}");
        servers.stop(id);
        assert!(matches!(
            events.recv_timeout(wait).unwrap(),
            Event::Stopped { .. }
        ));
        assert!(servers.send(id, "x".into()).is_err());

        servers
            .start(sh("echo broken >&2"), move |event| {
                drop(sender.send(event));
            })
            .unwrap();
        let Event::Stopped { reason } = events.recv_timeout(wait).unwrap() else {
            panic!("expected it to stop");
        };
        assert_eq!(reason, "broken");
    }
}
