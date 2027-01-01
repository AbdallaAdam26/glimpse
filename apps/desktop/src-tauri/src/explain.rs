//! Plain-English explanations from an AI service the reader connects.
//! Nothing leaves this computer until they connect one and allow the open folder or file.

mod guard;
mod key;
mod prompt;
mod reply;
mod service;

use crate::{commands::config_dir, files::Session, storage, workspace};
use prompt::Request;
use reply::Explanation;
use serde::{Deserialize, Serialize};
use service::{Provider, Service};
use sha2::{Digest, Sha256};
use std::{
    path::Path,
    sync::{Mutex, MutexGuard},
};
use tauri::{AppHandle, Manager, async_runtime::JoinHandle};
use zeroize::Zeroizing;

const FILE: &str = "explain.json";
const MAX_ALLOWED: usize = 200;
const BUSY: &str = "AI settings are busy. Try again.";
const NOT_ALLOWED: &str = "Allow AI for this code first.";

#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Saved {
    service: Service,
    connected: bool,
    /// The service was connected without a key, so none is looked up later.
    anonymous: bool,
    /// Hashes of a folder or file together with the service it may be sent to.
    allowed: Vec<String>,
}

pub struct Ai {
    saved: Mutex<()>,
    key: Mutex<Option<Zeroizing<String>>>,
    running: Mutex<Option<JoinHandle<()>>>,
    session: String,
}

impl Default for Ai {
    fn default() -> Self {
        Self {
            saved: Mutex::default(),
            key: Mutex::default(),
            running: Mutex::default(),
            session: uuid::Uuid::new_v4().to_string(),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    provider: Provider,
    name: String,
    model: String,
    base_url: String,
    connected: bool,
    allowed: bool,
}

fn lock<T>(mutex: &Mutex<T>) -> Result<MutexGuard<'_, T>, String> {
    mutex.lock().map_err(|_| BUSY.into())
}

fn grant(service: &Service, scope: &str) -> String {
    let mut hash = Sha256::new();
    for part in [service.base_url.as_str(), scope] {
        hash.update((part.len() as u64).to_le_bytes());
        hash.update(part);
    }
    hex::encode(hash.finalize())
}

fn load(dir: &Path) -> Result<Saved, String> {
    storage::load(dir, FILE).map_err(String::from)
}

/// The folder or single file a permission covers, or nothing when no code is open.
fn scope(app: &AppHandle, id: Option<&str>) -> Result<Option<String>, String> {
    if let Some(id) = id {
        let state = app.state::<workspace::commands::WorkspaceState>();
        let workspace = state.read().map_err(|err| err.to_string())?;
        let root = workspace.granted_path(id).map_err(|err| err.to_string())?;
        return Ok(root.to_str().map(str::to_owned));
    }
    let state = app.state::<Mutex<Session>>();
    let session = state.lock().map_err(|_| BUSY)?;
    Ok(session.active_path().map(str::to_owned))
}

async fn blocking<T: Send + 'static>(
    app: AppHandle,
    action: impl FnOnce(&AppHandle, &Ai) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || action(&app, &app.state::<Ai>()))
        .await
        .map_err(|_| BUSY)?
}

#[tauri::command]
pub async fn ai_status(app: AppHandle, id: Option<String>) -> Result<Status, String> {
    blocking(app, move |app, ai| {
        let _guard = lock(&ai.saved)?;
        let saved = load(&config_dir(app)?)?;
        let scope = scope(app, id.as_deref())?;
        let connected = usable(&saved, lock(&ai.key)?.is_some());
        Ok(Status {
            allowed: scope
                .is_some_and(|scope| saved.allowed.contains(&grant(&saved.service, &scope))),
            provider: saved.service.provider,
            name: saved.service.name(),
            model: saved.service.model,
            base_url: saved.service.base_url,
            connected,
        })
    })
    .await
}

#[tauri::command]
pub async fn ai_connect(
    app: AppHandle,
    provider: Provider,
    base_url: String,
    model: String,
    key: String,
) -> Result<(), String> {
    let key = Zeroizing::new(key);
    blocking(app, move |app, ai| {
        let service = Service::new(provider, &base_url, &model)?;
        let key = Zeroizing::new(key.trim().to_owned());
        if key.is_empty() && provider == Provider::Go {
            return Err("Enter your API key.".into());
        }
        if key.len() > 4096 || !key.bytes().all(|b| b.is_ascii_graphic()) {
            return Err("That doesn’t look like an API key. Check it and paste it again.".into());
        }
        let _guard = lock(&ai.saved)?;
        let dir = config_dir(app)?;
        let mut saved = load(&dir)?;
        saved.anonymous = key.is_empty();
        if saved.anonymous {
            key::forget()?;
        } else {
            key::store(&key)?;
        }
        *lock(&ai.key)? = Some(key);
        saved.service = service;
        saved.connected = true;
        storage::save(&dir, FILE, &saved).map_err(String::from)
    })
    .await
}

#[tauri::command]
pub async fn ai_disconnect(app: AppHandle) -> Result<(), String> {
    blocking(app, |app, ai| {
        stop(ai)?;
        let _guard = lock(&ai.saved)?;
        let dir = config_dir(app)?;
        let mut saved = load(&dir)?;
        saved.connected = false;
        storage::save(&dir, FILE, &saved)?;
        *lock(&ai.key)? = None;
        key::forget()
    })
    .await
}

#[tauri::command]
pub async fn ai_allow(app: AppHandle, id: Option<String>, allow: bool) -> Result<(), String> {
    blocking(app, move |app, ai| {
        let scope = scope(app, id.as_deref())?.ok_or("Open some code first.")?;
        if !allow {
            stop(ai)?;
        }
        let _guard = lock(&ai.saved)?;
        let dir = config_dir(app)?;
        let mut saved = load(&dir)?;
        let grant = grant(&saved.service, &scope);
        saved.allowed.retain(|item| item != &grant);
        if allow {
            saved.allowed.push(grant);
            let extra = saved.allowed.len().saturating_sub(MAX_ALLOWED);
            saved.allowed.drain(..extra);
        }
        storage::save(&dir, FILE, &saved).map_err(String::from)
    })
    .await
}

fn stop(ai: &Ai) -> Result<(), String> {
    if let Some(running) = lock(&ai.running)?.take() {
        running.abort();
    }
    Ok(())
}

#[tauri::command]
pub async fn ai_cancel(app: AppHandle) -> Result<(), String> {
    stop(&app.state::<Ai>())
}

/// Where keys last only until the app closes, a restart means connecting again.
fn usable(saved: &Saved, has_key: bool) -> bool {
    saved.connected && (saved.anonymous || has_key || key::LASTS)
}

/// A service connected without a key must keep working after a restart.
fn saved_key(saved: &Saved) -> Result<Zeroizing<String>, String> {
    if saved.anonymous {
        return Ok(Zeroizing::default());
    }
    key::read()
}

/// Confirms that this exact code may be sent, then returns where to send it.
fn prepare(
    app: &AppHandle,
    ai: &Ai,
    id: Option<&str>,
    request: &Request,
) -> Result<(Service, Zeroizing<String>), String> {
    request.check()?;
    {
        let state = app.state::<Mutex<Session>>();
        let session = state.lock().map_err(|_| BUSY)?;
        let open = session.active_path() == Some(request.path.as_str());
        if !open || session.active_workspace().map(|(open, _)| open) != id {
            return Err("The open file changed. Try again.".into());
        }
    }
    let name = Path::new(&request.path)
        .file_name()
        .and_then(|n| n.to_str());
    if !name.is_some_and(workspace::sendable) {
        return Err(
            "This kind of file often holds passwords or keys, so Glimpse won’t send it.".into(),
        );
    }
    let _guard = lock(&ai.saved)?;
    let saved = load(&config_dir(app)?)?;
    if !saved.connected {
        return Err("Connect an AI service in Settings first.".into());
    }
    let scope = scope(app, id)?.ok_or(NOT_ALLOWED)?;
    if !saved.allowed.contains(&grant(&saved.service, &scope)) {
        return Err(NOT_ALLOWED.into());
    }
    let mut key = lock(&ai.key)?;
    if key.is_none() {
        *key = Some(saved_key(&saved)?);
    }
    Ok((saved.service, key.clone().unwrap_or_default()))
}

#[tauri::command]
pub async fn ai_explain(
    app: AppHandle,
    id: Option<String>,
    request: Request,
) -> Result<Explanation, String> {
    let sent = request.clone();
    let (service, key) = blocking(app.clone(), move |app, ai| {
        prepare(app, ai, id.as_deref(), &sent)
    })
    .await?;
    let ai = app.state::<Ai>();
    let session = ai.session.clone();
    let (reply, answer) = tokio::sync::oneshot::channel();
    let task = tauri::async_runtime::spawn(async move {
        let _ = reply.send(service.explain(&key, &session, &request).await);
    });
    // Only the latest question matters, so a new one stops the one before it.
    if let Some(previous) = lock(&ai.running)?.replace(task) {
        previous.abort();
    }
    answer.await.map_err(|_| "Stopped.")?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_permission_covers_one_place_and_one_service() {
        let go = Service::new(Provider::Go, "", "").unwrap();
        let other = Service::new(Provider::Custom, "https://example.com/v1", "m").unwrap();
        assert_eq!(grant(&go, "/project"), grant(&go, "/project"));
        assert_ne!(grant(&go, "/project"), grant(&go, "/project/src"));
        assert_ne!(grant(&go, "/project"), grant(&other, "/project"));
    }

    #[test]
    fn saved_settings_never_contain_the_key_or_a_readable_path() {
        let go = Service::new(Provider::Go, "", "").unwrap();
        let saved = Saved {
            allowed: vec![grant(&go, "/Users/someone/project")],
            service: go,
            connected: true,
            anonymous: false,
        };
        let text = serde_json::to_string(&saved).unwrap();
        assert!(!text.contains("someone") && !text.contains("key"));
    }

    #[test]
    fn a_service_without_a_key_survives_a_restart() {
        let dir = tempfile::tempdir().unwrap();
        let dir = dir.path().canonicalize().unwrap();
        let before = Saved {
            connected: true,
            anonymous: true,
            ..Saved::default()
        };
        storage::save(&dir, FILE, &before).unwrap();
        let after = load(&dir).unwrap();
        assert!(after.connected);
        assert_eq!(saved_key(&after).unwrap().as_str(), "");
    }

    #[test]
    fn a_lost_key_shows_as_disconnected() {
        let mut saved = Saved {
            connected: true,
            ..Saved::default()
        };
        assert!(usable(&saved, true));
        assert_eq!(usable(&saved, false), cfg!(target_os = "macos"));
        saved.anonymous = true;
        assert!(usable(&saved, false));
        saved.connected = false;
        assert!(!usable(&saved, true));
    }

    #[test]
    fn nothing_is_allowed_by_default() {
        let dir = tempfile::tempdir().unwrap();
        let saved = load(&dir.path().canonicalize().unwrap()).unwrap();
        assert!(!saved.connected && saved.allowed.is_empty());
    }
}
