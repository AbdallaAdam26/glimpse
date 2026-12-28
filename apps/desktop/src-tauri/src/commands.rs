use crate::{
    files::{Document, Session},
    history::Version,
};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

async fn with_session<T: Send + 'static>(
    app: AppHandle,
    action: impl FnOnce(&mut Session) -> std::io::Result<T> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Mutex<Session>>();
        let mut session = state
            .try_lock()
            .map_err(|_| "File operation unavailable or already in progress.")?;
        action(&mut session).map_err(|err| err.to_string())
    })
    .await
    .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn open_file(app: AppHandle) -> Result<Option<Document>, String> {
    with_session(app, |session| {
        session.open(rfd::FileDialog::new().pick_file())
    })
    .await
}

#[tauri::command]
pub async fn save_file(
    app: AppHandle,
    path: String,
    original: String,
    text: String,
) -> Result<(), String> {
    with_session(app, move |session| session.save(&path, &original, text)).await
}

#[tauri::command]
pub async fn list_history(app: AppHandle, path: String) -> Result<Vec<Version>, String> {
    with_session(app, move |session| session.list_history(&path)).await
}

#[tauri::command]
pub async fn read_history(app: AppHandle, path: String, id: String) -> Result<String, String> {
    with_session(app, move |session| session.read_history(&path, &id)).await
}

#[tauri::command]
pub async fn clear_history(app: AppHandle, path: String) -> Result<(), String> {
    with_session(app, move |session| session.clear_history(&path)).await
}
