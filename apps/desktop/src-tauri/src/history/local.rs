mod model;
mod store;

use crate::{commands::with_session, workspace::commands::WorkspaceState};
use std::io::{self, Error};
use store::Store;
use tauri::{AppHandle, Manager};

#[derive(serde::Serialize)]
pub struct Listing {
    revision: String,
    entries: Vec<super::Version>,
}

async fn run<T: Send + 'static>(
    app: AppHandle,
    path: String,
    action: impl FnOnce(&Store<'_>) -> io::Result<T> + Send + 'static,
) -> Result<T, String> {
    with_session(app.clone(), move |session| {
        let data = app
            .path()
            .app_local_data_dir()
            .map_err(|_| Error::other("Local revision directory unavailable."))?;
        let state = app.state::<WorkspaceState>();
        let workspace = state.read()?;
        let store = Store::new(session, &path, &data, workspace.root_path());
        action(&store)
    })
    .await
}

#[tauri::command]
pub async fn list_local_revisions(app: AppHandle, path: String) -> Result<Listing, String> {
    run(app, path, |store| store.list()).await
}

#[tauri::command]
pub async fn save_local_revision(
    app: AppHandle,
    path: String,
    revision: String,
    text: String,
) -> Result<Listing, String> {
    run(app, path, move |store| store.save(&revision, text)).await
}

#[tauri::command]
pub async fn delete_local_revision(
    app: AppHandle,
    path: String,
    revision: String,
    id: String,
) -> Result<Listing, String> {
    run(app, path, move |store| store.delete(&revision, &id)).await
}

#[tauri::command]
pub async fn read_local_revision(
    app: AppHandle,
    path: String,
    revision: String,
    id: String,
) -> Result<String, String> {
    run(app, path, move |store| store.read(&revision, &id)).await
}

#[cfg(test)]
mod tests;
