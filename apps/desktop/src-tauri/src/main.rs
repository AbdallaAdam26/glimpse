#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;

use files::{Document, Session};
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
async fn open_file(app: AppHandle) -> Result<Option<Document>, String> {
    with_session(app, |session| {
        session.open(rfd::FileDialog::new().pick_file())
    })
    .await
}

#[tauri::command]
async fn save_file(
    app: AppHandle,
    path: String,
    original: String,
    text: String,
) -> Result<(), String> {
    with_session(app, move |session| session.save(&path, &original, text)).await
}

fn main() {
    tauri::Builder::default()
        .manage(Mutex::new(Session::default()))
        .invoke_handler(tauri::generate_handler![open_file, save_file])
        .run(tauri::generate_context!())
        .expect("failed to run Glimpse");
}
