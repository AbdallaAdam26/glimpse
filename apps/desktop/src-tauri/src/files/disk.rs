pub(crate) mod reload;
pub(crate) mod status;

use super::Session;
use crate::{commands::with_session, new_file, storage};
use glimpse_core::{SOURCE_LIMIT, check_text, read_text};
use same_file::Handle;
use std::{
    io::{self, Error},
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard},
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

fn claim(session: &Mutex<Session>) -> io::Result<MutexGuard<'_, Session>> {
    session
        .try_lock()
        .map_err(|_| Error::other("File operation in progress."))
}

fn missing() -> Error {
    Error::other("The active file is missing.")
}

pub(crate) fn current(path: &Path) -> io::Result<Handle> {
    lookup(path)?.ok_or_else(missing)
}

fn lookup(path: &Path) -> io::Result<Option<Handle>> {
    let parent = path.parent().ok_or_else(|| Error::other(UNSAFE))?;
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .filter(|n| !n.contains([':', '\\']))
        .ok_or_else(|| Error::other(UNSAFE))?;
    let Some(file) = storage::existing(parent, name).map_err(|_| Error::other(UNSAFE))? else {
        return Ok(None);
    };
    if path.canonicalize()? != path {
        return Err(Error::other(UNSAFE));
    }
    Handle::from_file(file).map(Some)
}

fn read(session: &Session, path: &str) -> io::Result<String> {
    grant(session, path)?;
    snapshot(Path::new(path))
        .map_err(|error| match error.kind() {
            io::ErrorKind::InvalidData => Error::new(
                error.kind(),
                "Restore a UTF-8 text file at this path, then refresh.",
            ),
            _ => error,
        })?
        .map(|(_, text)| text)
        .ok_or_else(missing)
}

fn snapshot(path: &Path) -> io::Result<Option<(Handle, String)>> {
    let Some(disk) = lookup(path)? else {
        return Ok(None);
    };
    read_snapshot(disk, SOURCE_LIMIT, || current(path)).map(Some)
}

fn read_snapshot(
    disk: Handle,
    limit: u64,
    verify: impl FnOnce() -> io::Result<Handle>,
) -> io::Result<(Handle, String)> {
    DiskRead::read(disk, limit)?.verify(verify()?)
}

pub(crate) struct DiskRead {
    disk: Handle,
    before: std::fs::Metadata,
    text: String,
}

impl DiskRead {
    pub(crate) fn read(disk: Handle, limit: u64) -> io::Result<Self> {
        let file = disk.as_file();
        let before = file.metadata()?;
        let text = read_text(file, limit)?;
        Ok(Self { disk, before, text })
    }

    pub(crate) fn verify(self, current: Handle) -> io::Result<(Handle, String)> {
        if current != self.disk
            || self.before.len() != self.text.len() as u64
            || self.before.modified()? != self.disk.as_file().metadata()?.modified()?
        {
            return Err(Error::other("File changed during comparison. Try again."));
        }
        Ok((self.disk, self.text))
    }
}

fn copy(
    session: &Mutex<Session>,
    path: &str,
    text: &str,
    choose: impl FnOnce() -> Option<PathBuf>,
) -> io::Result<bool> {
    let generation = grant(&*claim(session)?, path)?;
    check_text(text, SOURCE_LIMIT)?;
    let Some(destination) = choose() else {
        return Ok(false);
    };
    let session = claim(session)?;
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
