use super::{
    Listing, Peek, Root, Selection, Workspace,
    scan::{self, Files},
    search::{self, Results},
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

    fn files(&self, id: &str) -> io::Result<Files> {
        self.enumerate(id, |root, current| scan::collect(root, current))
    }

    fn search(&self, id: &str, query: &str) -> io::Result<Results> {
        self.enumerate(id, |root, current| search::run(root, query, current))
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

#[tauri::command]
pub async fn workspace_files(app: AppHandle, id: String) -> Result<Files, String> {
    run(app, move |workspace, _| workspace.files(&id)).await
}

#[tauri::command]
pub async fn search_workspace(
    app: AppHandle,
    id: String,
    query: String,
) -> Result<Results, String> {
    run(app, move |workspace, _| workspace.search(&id, &query)).await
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

async fn with_workspace_session<T: Send + 'static>(
    app: AppHandle,
    action: impl FnOnce(&Workspace, &Session) -> io::Result<T> + Send + 'static,
) -> Result<T, String> {
    run(app, move |workspace, app| {
        let state = app.state::<Mutex<Session>>();
        let session = state
            .try_lock()
            .map_err(|_| io::Error::other("File operation in progress."))?;
        let workspace = workspace.read()?;
        action(&workspace, &session)
    })
    .await
}

#[tauri::command]
pub async fn read_context_attachment(
    app: AppHandle,
    id: String,
    path: String,
    relative_path: String,
) -> Result<Peek, String> {
    with_workspace_session(app, move |workspace, session| {
        workspace.attachment(&id, &path, &relative_path, session)
    })
    .await
}

#[tauri::command]
pub async fn peek_workspace_import(
    app: AppHandle,
    id: String,
    from_path: String,
    specifier: String,
) -> Result<Peek, String> {
    with_workspace_session(app, move |workspace, session| {
        workspace.peek_import(&id, &from_path, &specifier, session)
    })
    .await
}

#[tauri::command]
pub async fn verify_workspace_import(
    app: AppHandle,
    id: String,
    path: String,
    relative_path: String,
    specifier: String,
) -> Result<bool, String> {
    with_workspace_session(app, move |workspace, session| {
        Ok(workspace.verify_import(&id, &path, &relative_path, &specifier, session))
    })
    .await
}

#[cfg(test)]
mod tests;
