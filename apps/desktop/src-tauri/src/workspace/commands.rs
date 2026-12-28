use super::{Listing, Selection, Workspace};
use crate::files::{Document, Session};
use std::{io, sync::Mutex};
use tauri::{AppHandle, Manager};

async fn run<T: Send + 'static>(
    app: AppHandle,
    action: impl FnOnce(&mut Workspace, &AppHandle) -> io::Result<T> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Mutex<Workspace>>();
        let mut workspace = state.try_lock().map_err(|_| "Workspace busy.")?;
        action(&mut workspace, &app).map_err(|err| err.to_string())
    })
    .await
    .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn open_workspace(app: AppHandle) -> Result<Option<Selection>, String> {
    run(app, |workspace, _| {
        workspace.select(rfd::FileDialog::new().pick_folder())
    })
    .await
}

#[tauri::command]
pub async fn list_workspace(
    app: AppHandle,
    id: String,
    relative_path: String,
) -> Result<Listing, String> {
    run(app, move |workspace, _| workspace.list(&id, &relative_path)).await
}

#[tauri::command]
pub async fn open_workspace_file(
    app: AppHandle,
    id: String,
    relative_path: String,
) -> Result<Document, String> {
    run(app, move |workspace, app| {
        let state = app.state::<Mutex<Session>>();
        let mut session = state
            .try_lock()
            .map_err(|_| io::Error::other("File operation in progress."))?;
        workspace.open(&id, &relative_path, &mut session)
    })
    .await
}
