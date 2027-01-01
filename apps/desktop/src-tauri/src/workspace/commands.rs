pub mod active;

use super::{
    Listing, Peek, Root, Selection, Workspace, change as entries,
    edit::{self, Everything, Query, Rewrite},
    recent::{self, Recent},
    scan::{self, Files},
    search::{self, Results},
};
use crate::{
    commands::config_dir,
    files::{Document, Followed, Session},
};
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

    fn search(&self, id: &str, query: &str, options: search::Options) -> io::Result<Results> {
        self.enumerate(id, |root, current| {
            search::run(root, query, options, current)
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

/// Remembers the open folder. Failing to do so must not stop it from opening.
fn remember(state: &WorkspaceState, app: &AppHandle, selection: &Selection) {
    if let (Ok(workspace), Ok(dir)) = (state.read(), config_dir(app))
        && let Ok(path) = workspace.granted_path(&selection.id)
    {
        let _ = recent::add(&dir, path);
    }
}

#[tauri::command]
pub async fn open_workspace(app: AppHandle) -> Result<Option<Selection>, String> {
    run(app, |state, app| {
        let selection = state.choose(|| rfd::FileDialog::new().pick_folder())?;
        if let Some(selection) = &selection {
            crate::tools::stop_all(app);
            remember(state, app, selection);
        }
        Ok(selection)
    })
    .await
}

#[tauri::command]
pub async fn recent_workspaces(app: AppHandle) -> Result<Vec<Recent>, String> {
    run(app, |_, app| {
        let dir = config_dir(app).map_err(io::Error::other)?;
        Ok(recent::list(&dir, app.path().home_dir().ok().as_deref()))
    })
    .await
}

/// Opens a folder the reader chose before. The page only names it by key, never by path.
#[tauri::command]
pub async fn open_recent_workspace(app: AppHandle, key: String) -> Result<Selection, String> {
    run(app, move |state, app| {
        let dir = config_dir(app).map_err(io::Error::other)?;
        let missing = || io::Error::other("It may have moved. Open it again.");
        let path = recent::find(&dir, &key).ok_or_else(missing)?;
        let selection = state.choose(|| Some(path))?.ok_or_else(missing)?;
        crate::tools::stop_all(app);
        remember(state, app, &selection);
        Ok(selection)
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

/// Every match in the folder, with what each would become.
#[tauri::command]
pub async fn find_everywhere(
    app: AppHandle,
    id: String,
    query: Query,
) -> Result<Everything, String> {
    run(app, move |workspace, _| {
        workspace.enumerate(&id, |root, current| edit::find(root, &query, current))
    })
    .await
}

/// Changes files that aren't open in a tab. Open ones are changed by the page, so they can be undone.
#[tauri::command]
pub async fn rewrite_files(
    app: AppHandle,
    id: String,
    changes: Vec<Rewrite>,
) -> Result<(), String> {
    change(app, move |workspace, session| {
        workspace.rewrite(&id, &changes, |path| session.has(path))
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

/// Changes the folder while no file is being opened or saved, so open tabs always follow.
async fn change<T: Send + 'static>(
    app: AppHandle,
    action: impl FnOnce(&Workspace, &mut Session) -> io::Result<T> + Send + 'static,
) -> Result<T, String> {
    run(app, move |workspace, app| {
        let state = app.state::<Mutex<Session>>();
        let mut session = state
            .lock()
            .map_err(|_| io::Error::other("File operation unavailable."))?;
        action(&*workspace.read()?, &mut session)
    })
    .await
}

#[tauri::command]
pub async fn create_entry(
    app: AppHandle,
    id: String,
    parent: String,
    name: String,
    directory: bool,
) -> Result<String, String> {
    change(app, move |workspace, _| {
        workspace.create(&id, &parent, &name, directory)
    })
    .await
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Renamed {
    relative_path: String,
    open: Vec<Followed>,
}

#[tauri::command]
pub async fn rename_entry(
    app: AppHandle,
    id: String,
    relative_path: String,
    name: String,
) -> Result<Renamed, String> {
    change(app, move |workspace, session| {
        let moved = workspace.rename(&id, &relative_path, &name)?;
        let open = session.follow(&moved);
        Ok(Renamed {
            relative_path: moved.to_relative,
            open,
        })
    })
    .await
}

/// Moves a file or folder to the Trash, and says which open files went with it.
#[tauri::command]
pub async fn trash_entry(
    app: AppHandle,
    id: String,
    relative_path: String,
) -> Result<Vec<String>, String> {
    change(app, move |workspace, session| {
        let removed = workspace.remove(&id, &relative_path, entries::trash)?;
        Ok(session.forget(&removed))
    })
    .await
}
