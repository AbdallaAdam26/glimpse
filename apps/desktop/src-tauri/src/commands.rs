use crate::{
    files::{Document, Session},
    history::Version,
    settings::{
        self, ReaderSettings,
        appearance::{self, Appearance},
        profiles::{self, Snapshot},
    },
};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

pub(crate) async fn with_session<T: Send + 'static>(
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
pub async fn get_source_read_only(app: AppHandle) -> Result<bool, String> {
    with_session(app, |session| Ok(session.source_read_only())).await
}

#[tauri::command]
pub async fn set_source_read_only(app: AppHandle, read_only: bool) -> Result<bool, String> {
    with_session(app, move |session| {
        Ok(session.set_source_read_only(read_only))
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

fn config_dir(app: &AppHandle) -> Result<std::path::PathBuf, &'static str> {
    app.path()
        .app_config_dir()
        .map_err(|_| "Settings directory unavailable.")
}

#[tauri::command]
pub async fn load_reader_settings(app: AppHandle) -> Result<ReaderSettings, &'static str> {
    let dir = config_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || settings::load(&dir))
        .await
        .map_err(|_| "Could not load reader settings.")?
}

#[tauri::command]
pub async fn save_reader_settings(
    app: AppHandle,
    settings: serde_json::Value,
) -> Result<(), &'static str> {
    let settings = ReaderSettings::from_input(settings)?;
    let dir = config_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || settings::save(&dir, settings))
        .await
        .map_err(|_| "Could not save reader settings.")?
}

#[tauri::command]
pub async fn load_reader_profiles(app: AppHandle) -> Result<Snapshot, &'static str> {
    let dir = config_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || profiles::load(&dir))
        .await
        .map_err(|_| "Could not load reader profiles.")?
}

#[tauri::command]
pub async fn save_reader_profiles(
    app: AppHandle,
    revision: String,
    profiles: serde_json::Value,
) -> Result<Snapshot, &'static str> {
    let dir = config_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || profiles::save(&dir, &revision, profiles))
        .await
        .map_err(|_| "Could not save reader profiles.")?
}

#[tauri::command]
pub async fn load_appearance(app: AppHandle) -> Result<Appearance, &'static str> {
    let dir = config_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || appearance::load(&dir))
        .await
        .map_err(|_| "Could not load appearance.")?
}

#[tauri::command]
pub async fn save_appearance(
    app: AppHandle,
    settings: serde_json::Value,
) -> Result<(), &'static str> {
    let dir = config_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || appearance::save(&dir, settings))
        .await
        .map_err(|_| "Could not save appearance.")?
}
