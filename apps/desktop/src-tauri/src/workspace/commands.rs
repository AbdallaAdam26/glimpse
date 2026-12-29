pub mod active;

use super::{
    Listing, Peek, Root, Selection, Workspace, level,
    overview::{self, Overview},
    pins::{self, Snapshot},
    scan::{self, Files},
    search::{self, Results},
    symbols::{self, Candidates},
};
use crate::files::{Document, Session};
use std::{
    io,
    sync::{Mutex, RwLock, RwLockReadGuard},
};
use tauri::{AppHandle, Manager};

#[derive(Default)]
pub struct WorkspaceState {
    current: RwLock<Workspace>,
    picker: Mutex<()>,
    enumeration: Mutex<()>,
}

impl WorkspaceState {
    pub(crate) fn read(&self) -> io::Result<RwLockReadGuard<'_, Workspace>> {
        self.current
            .read()
            .map_err(|_| io::Error::other("Workspace unavailable."))
    }

    fn enumerate<T>(
        &self,
        id: &str,
        action: impl FnOnce(&Root, &dyn Fn() -> io::Result<()>) -> io::Result<T>,
    ) -> io::Result<T> {
        let _scan = self
            .enumeration
            .try_lock()
            .map_err(|_| io::Error::other("File search already in progress."))?;
        let grant = || {
            self.current
                .try_read()
                .map_err(|_| io::Error::other("Workspace changing."))?
                .current(id)
                .cloned()
        };
        let root = grant()?;
        action(&root, &|| grant().map(|_| ()))
    }

    fn overview(&self, id: &str) -> io::Result<Overview> {
        self.enumerate(id, |root, current| overview::run(root, current))
    }

    fn files(&self, id: &str) -> io::Result<Files> {
        self.enumerate(id, |root, current| scan::collect(root, current))
    }

    fn search(&self, id: &str, query: &str, options: search::Options) -> io::Result<Results> {
        self.enumerate(id, |root, current| {
            search::run(root, query, options, current)
        })
    }

    fn symbols(
        &self,
        id: &str,
        query: &str,
        path_contains: &str,
        ignore_case: Option<bool>,
    ) -> io::Result<Candidates> {
        if ignore_case == Some(false) {
            return Err(io::Error::other(
                "Pass true or omit disabled search options.",
            ));
        }
        self.enumerate(id, |root, current| {
            symbols::run(root, query, path_contains, ignore_case.is_some(), current)
        })
    }

    fn choose(
        &self,
        pick: impl FnOnce() -> Option<std::path::PathBuf>,
    ) -> io::Result<Option<Selection>> {
        let _dialog = self
            .picker
            .try_lock()
            .map_err(|_| io::Error::other("Folder picker already open."))?;
        let Some(path) = pick() else { return Ok(None) };
        self.current
            .write()
            .map_err(|_| io::Error::other("Workspace unavailable."))?
            .select(Some(path))
    }
}

async fn run<T: Send + 'static>(
    app: AppHandle,
    action: impl FnOnce(&WorkspaceState, &AppHandle) -> io::Result<T> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<WorkspaceState>();
        action(&state, &app).map_err(|err| err.to_string())
    })
    .await
    .map_err(|err| err.to_string())?
}

#[tauri::command]
pub async fn open_workspace(app: AppHandle) -> Result<Option<Selection>, String> {
    run(app, |workspace, _| {
        workspace.choose(|| rfd::FileDialog::new().pick_folder())
    })
    .await
}

#[tauri::command]
pub async fn list_workspace(
    app: AppHandle,
    id: String,
    relative_path: String,
) -> Result<Listing, String> {
    run(app, move |workspace, _| {
        workspace.read()?.list(&id, &relative_path)
    })
    .await
}

async fn workspace_record<T: Send + 'static>(
    app: AppHandle,
    action: impl FnOnce(&Workspace, &std::path::Path) -> io::Result<T> + Send + 'static,
) -> Result<T, String> {
    run(app, move |state, app| {
        let data = app
            .path()
            .app_local_data_dir()
            .map_err(|_| io::Error::other("Local workspace storage unavailable."))?;
        let workspace = state.read()?;
        action(&workspace, &data)
    })
    .await
}

#[tauri::command]
pub async fn load_workspace_level(app: AppHandle, id: String) -> Result<level::Snapshot, String> {
    workspace_record(app, move |workspace, data| {
        level::access(workspace, &id, data, None)
    })
    .await
}

#[tauri::command]
pub async fn save_workspace_level(
    app: AppHandle,
    id: String,
    revision: String,
    level: serde_json::Value,
) -> Result<level::Snapshot, String> {
    workspace_record(app, move |workspace, data| {
        level::access(workspace, &id, data, Some((revision, level)))
    })
    .await
}

#[tauri::command]
pub async fn load_workspace_pins(app: AppHandle, id: String) -> Result<Snapshot, String> {
    workspace_record(app, move |workspace, data| {
        pins::access(workspace, &id, data, None)
    })
    .await
}

#[tauri::command]
pub async fn save_workspace_pins(
    app: AppHandle,
    id: String,
    revision: String,
    pins: serde_json::Value,
) -> Result<Snapshot, String> {
    workspace_record(app, move |workspace, data| {
        pins::access(workspace, &id, data, Some((revision, pins)))
    })
    .await
}

#[tauri::command]
pub async fn workspace_overview(app: AppHandle, id: String) -> Result<Overview, String> {
    run(app, move |workspace, _| workspace.overview(&id)).await
}

#[tauri::command]
pub async fn workspace_files(app: AppHandle, id: String) -> Result<Files, String> {
    run(app, move |workspace, _| workspace.files(&id)).await
}

#[tauri::command]
pub async fn search_workspace(
    app: AppHandle,
    id: String,
    query: String,
    ignore_case: Option<bool>,
    whole_word: Option<bool>,
    path_contains: Option<String>,
    caller_for: Option<String>,
) -> Result<Results, String> {
    if ignore_case == Some(false) || whole_word == Some(false) {
        return Err("Pass true or omit disabled search options.".into());
    }
    let options = search::Options {
        ignore_case: ignore_case.is_some(),
        whole_word: whole_word.is_some(),
        path_contains: path_contains.unwrap_or_default(),
        caller_for,
    };
    run(app, move |workspace, _| {
        workspace.search(&id, &query, options)
    })
    .await
}

#[tauri::command]
pub async fn workspace_symbol_candidates(
    app: AppHandle,
    id: String,
    query: String,
    path_contains: Option<String>,
    ignore_case: Option<bool>,
) -> Result<Candidates, String> {
    run(app, move |workspace, _| {
        workspace.symbols(
            &id,
            &query,
            path_contains.as_deref().unwrap_or_default(),
            ignore_case,
        )
    })
    .await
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
        workspace.read()?.open(&id, &relative_path, &mut session)
    })
    .await
}

#[tauri::command]
pub async fn peek_workspace_file(
    app: AppHandle,
    id: String,
    relative_path: String,
) -> Result<Peek, String> {
    run(app, move |workspace, _| {
        workspace.read()?.peek(&id, &relative_path)
    })
    .await
}

#[cfg(test)]
mod tests;
