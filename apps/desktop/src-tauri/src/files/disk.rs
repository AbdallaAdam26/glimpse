use super::Session;
use crate::{commands::with_session, new_file, storage};
use glimpse_core::{SOURCE_LIMIT, check_text, read_text};
use same_file::Handle;
use std::{
    io::{self, Error},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager};

const UNSAFE: &str = "Cannot safely read the active file on disk.";
const STALE: &str = "The active document changed. Try again.";

fn grant(session: &Session, path: &str) -> io::Result<u64> {
    session
        .active_identity(path)
        .map_err(|_| Error::other(STALE))?;
    Ok(session.generation)
}

fn current(path: &Path) -> io::Result<Handle> {
    let parent = path.parent().ok_or_else(|| Error::other(UNSAFE))?;
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .filter(|n| !n.contains([':', '\\']))
        .ok_or_else(|| Error::other(UNSAFE))?;
    let file = storage::existing(parent, name)
        .map_err(|_| Error::other(UNSAFE))?
        .ok_or_else(|| Error::other("The active file is missing."))?;
    if path.canonicalize()? != path {
        return Err(Error::other(UNSAFE));
    }
    Handle::from_file(file)
}

fn read(session: &Session, path: &str) -> io::Result<String> {
    grant(session, path)?;
    let path = Path::new(path);
    let disk = current(path)?;
    let file = disk.as_file();
    let before = file.metadata()?;
    let text = read_text(file, SOURCE_LIMIT)?;
    if current(path)? != disk
        || before.len() != text.len() as u64
        || before.modified()? != file.metadata()?.modified()?
    {
        return Err(Error::other("File changed during comparison. Try again."));
    }
    Ok(text)
}

fn copy(
    session: &Mutex<Session>,
    path: &str,
    text: &str,
    choose: impl FnOnce() -> Option<PathBuf>,
) -> io::Result<bool> {
    let writable_session = || -> io::Result<_> {
        let guard = session
            .try_lock()
            .map_err(|_| Error::other("File operation in progress."))?;
        guard.require_source_writable()?;
        Ok(guard)
    };
    let generation = grant(&*writable_session()?, path)?;
    check_text(text, SOURCE_LIMIT)?;
    let Some(destination) = choose() else {
        return Ok(false);
    };
    let session = writable_session()?;
    if grant(&session, path)? != generation {
        return Err(Error::other(STALE));
    }
    new_file::write(&destination, text, || {
        let parent = destination.parent().ok_or_else(|| Error::other(UNSAFE))?;
        let name = destination
            .file_name()
            .ok_or_else(|| Error::other(UNSAFE))?;
        let target = parent.canonicalize()?.join(name);
        if target == Path::new(path) || target.to_string_lossy().eq_ignore_ascii_case(path) {
            return Err(Error::other("Choose a different name for the copy."));
        }
        Ok(())
    })?;
    Ok(true)
}

#[tauri::command]
pub async fn read_active_disk(app: AppHandle, path: String) -> Result<String, String> {
    with_session(app, move |session| read(session, &path)).await
}

#[tauri::command]
pub async fn save_copy(app: AppHandle, path: String, text: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        copy(&app.state::<Mutex<Session>>(), &path, &text, || {
            rfd::FileDialog::new()
                .set_title("Save a Copy to a New File")
                .save_file()
        })
        .map_err(|err| err.to_string())
    })
    .await
    .map_err(|_| "Could not save a copy.")?
}

#[cfg(test)]
mod tests;
