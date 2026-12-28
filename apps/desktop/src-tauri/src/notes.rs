mod export;
mod model;
mod store;

use crate::{commands::with_session, files::Session, workspace::commands::WorkspaceState};
use model::Note;
use serde::Serialize;
use serde_json::Value;
use std::{
    io::{self, Error},
    path::Path,
};
use tauri::{AppHandle, Manager};

#[derive(Debug, Serialize)]
pub struct Snapshot {
    revision: String,
    notes: Vec<Note>,
}

struct Update {
    revision: String,
    notes: Value,
}

fn access(
    session: &Session,
    path: &str,
    data: &Path,
    workspace: Option<&Path>,
    update: Option<Update>,
) -> io::Result<Snapshot> {
    session.verify_active(path)?;
    let store = store::Store::new(data, path, workspace)?;
    match update {
        None => store.load(),
        Some(update) => store.save(&update.revision, model::input(update.notes)?, || {
            session.verify_active(path)
        }),
    }
}

async fn run(app: AppHandle, path: String, update: Option<Update>) -> Result<Snapshot, String> {
    with_session(app.clone(), move |session| {
        let data = app
            .path()
            .app_local_data_dir()
            .map_err(|_| Error::other("Notes directory unavailable."))?;
        let state = app.state::<WorkspaceState>();
        let workspace = state.read()?;
        access(session, &path, &data, workspace.root_path(), update)
    })
    .await
}

#[tauri::command]
pub async fn load_notes(app: AppHandle, path: String) -> Result<Snapshot, String> {
    run(app, path, None).await
}

#[tauri::command]
pub async fn save_notes(
    app: AppHandle,
    path: String,
    revision: String,
    notes: Value,
) -> Result<Snapshot, String> {
    run(app, path, Some(Update { revision, notes })).await
}

#[tauri::command]
pub async fn export_notes(app: AppHandle, path: String, revision: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let data = app
            .path()
            .app_local_data_dir()
            .map_err(|_| "Notes directory unavailable.")?;
        export::run(
            &app.state::<std::sync::Mutex<Session>>(),
            &app.state::<WorkspaceState>(),
            &data,
            &path,
            &revision,
            || {
                rfd::FileDialog::new()
                    .set_title("Export notes to a new Markdown file")
                    .set_file_name("notes.md")
                    .add_filter("Markdown", &["md"])
                    .save_file()
            },
        )
        .map_err(|err| err.to_string())
    })
    .await
    .map_err(|_| "Could not export notes.")?
}

#[cfg(test)]
mod tests;
