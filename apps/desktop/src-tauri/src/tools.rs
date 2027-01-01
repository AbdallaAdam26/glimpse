//! Running the reader's own programs: language tools, formatters, Git and the terminal.
//! Nothing here starts until the reader has said they trust the open folder.

pub mod format;
pub mod git;
mod languages;
mod process;
pub mod servers;
#[cfg_attr(unix, path = "tools/terminal.rs")]
#[cfg_attr(windows, path = "tools/terminal_windows.rs")]
pub mod terminal;
mod trust;

use crate::{commands::config_dir, workspace::commands::WorkspaceState};
use std::{
    io::{self, Error},
    path::PathBuf,
};
use tauri::{AppHandle, Manager};

pub(crate) async fn blocking<T: Send + 'static>(
    app: AppHandle,
    action: impl FnOnce(&AppHandle) -> io::Result<T> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || action(&app).map_err(|error| error.to_string()))
        .await
        .map_err(|error| error.to_string())?
}

fn granted(app: &AppHandle, id: &str) -> io::Result<PathBuf> {
    let state = app.state::<WorkspaceState>();
    let workspace = state.read()?;
    Ok(workspace.granted_path(id)?.to_owned())
}

/// The open folder, if its programs may run.
fn trusted(app: &AppHandle, id: &str) -> io::Result<PathBuf> {
    let root = granted(app, id)?;
    let dir = config_dir(app).map_err(Error::other)?;
    if !trust::has(&dir, &root) {
        return Err(Error::other("Turn on code tools for this folder first."));
    }
    Ok(root)
}

/// Ends everything that belongs to the folder that was open.
pub(crate) fn stop_all(app: &AppHandle) {
    app.state::<servers::Servers>().stop_all();
    app.state::<terminal::Terminals>().stop_all();
}

#[tauri::command]
pub async fn tools_allowed(app: AppHandle, id: String) -> Result<bool, String> {
    blocking(app, move |app| {
        let root = granted(app, &id)?;
        Ok(trust::has(&config_dir(app).map_err(Error::other)?, &root))
    })
    .await
}

#[tauri::command]
pub async fn allow_tools(app: AppHandle, id: String, allow: bool) -> Result<(), String> {
    blocking(app, move |app| {
        let root = granted(app, &id)?;
        let dir = config_dir(app).map_err(Error::other)?;
        trust::set(&dir, &root, allow).map_err(Error::other)?;
        if !allow {
            stop_all(app);
        }
        Ok(())
    })
    .await
}
