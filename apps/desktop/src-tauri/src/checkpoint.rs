pub(crate) mod recovery;
mod store;

use crate::{
    commands::with_session,
    files::{Session, disk},
    workspace::commands::WorkspaceState,
};
use serde::Serialize;
use std::{
    io::{self, Error},
    path::Path,
};
use tauri::{AppHandle, Manager};

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    revision: String,
    text: Option<String>,
    saved_at: Option<u64>,
}

#[derive(Clone, Copy)]
enum Kind {
    Checkpoint,
    Recovery,
}

enum Request {
    Load,
    Save { revision: String, text: String },
    Clear { revision: String },
}

fn access(
    kind: Kind,
    session: &Session,
    path: &str,
    data: &Path,
    workspace: Option<&Path>,
    request: Request,
) -> io::Result<Snapshot> {
    let verify = || {
        let active = session.active_identity(path)?;
        if &disk::current(Path::new(path))? != active {
            return Err(Error::other("The active file changed. Reopen it first."));
        }
        Ok(())
    };
    verify()?;
    let store = store::Store::new(kind, data, path, workspace)?;
    match request {
        Request::Load => {
            let loaded = store.load()?;
            verify()?;
            Ok(loaded)
        }
        Request::Save { revision, text } => store.update(&revision, Some(text), verify),
        Request::Clear { revision } => store.update(&revision, None, verify),
    }
}

async fn run(
    kind: Kind,
    app: AppHandle,
    path: String,
    request: Request,
) -> Result<Snapshot, String> {
    with_session(app.clone(), move |session| {
        let data = app
            .path()
            .app_local_data_dir()
            .map_err(|_| Error::other("Local draft directory unavailable."))?;
        let state = app.state::<WorkspaceState>();
        let workspace = state.read()?;
        access(kind, session, &path, &data, workspace.root_path(), request)
    })
    .await
}

#[tauri::command]
pub async fn load_checkpoint(app: AppHandle, path: String) -> Result<Snapshot, String> {
    run(Kind::Checkpoint, app, path, Request::Load).await
}

#[tauri::command]
pub async fn save_checkpoint(
    app: AppHandle,
    path: String,
    revision: String,
    text: String,
) -> Result<Snapshot, String> {
    run(
        Kind::Checkpoint,
        app,
        path,
        Request::Save { revision, text },
    )
    .await
}

#[tauri::command]
pub async fn clear_checkpoint(
    app: AppHandle,
    path: String,
    revision: String,
) -> Result<Snapshot, String> {
    run(Kind::Checkpoint, app, path, Request::Clear { revision }).await
}

#[cfg(test)]
mod tests;
