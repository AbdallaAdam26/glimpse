use super::{Handle, STALE, Session, snapshot};
use std::{io, path::Path, sync::Mutex};
use tauri::{AppHandle, Manager};

#[derive(Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DiskStatus {
    Unchanged,
    Modified,
    Replaced,
    Missing,
    Unavailable,
}

const BUSY: &str = "File operation in progress.";

pub(super) fn check(
    state: &Mutex<Session>,
    path: &str,
    inspect: impl FnOnce(&Path) -> io::Result<Option<(Handle, String)>>,
) -> Result<DiskStatus, &'static str> {
    let (generation, baseline) = {
        let session = state.try_lock().map_err(|_| BUSY)?;
        let active = session
            .active
            .as_ref()
            .filter(|a| a.document.path == path)
            .ok_or(STALE)?;
        (session.generation, active.document.clone())
    };
    let result = inspect(Path::new(path))
        .map(|disk| disk.map(|(identity, text)| (identity, text == baseline.text)));
    let session = state.try_lock().map_err(|_| BUSY)?;
    if session.generation != generation {
        return Err(STALE);
    }
    let saved = session.active_identity(path).map_err(|_| STALE)?;
    Ok(match &result {
        Err(_) => DiskStatus::Unavailable,
        Ok(None) => DiskStatus::Missing,
        Ok(Some((identity, _))) if identity != saved => DiskStatus::Replaced,
        Ok(Some((_, true))) => DiskStatus::Unchanged,
        Ok(Some((_, false))) => DiskStatus::Modified,
    })
}

#[tauri::command]
pub async fn check_active_disk(app: AppHandle, path: String) -> Result<DiskStatus, String> {
    static CHECK: Mutex<()> = Mutex::new(());
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = CHECK.try_lock().map_err(|_| BUSY)?;
        check(&app.state::<Mutex<Session>>(), &path, snapshot)
    })
    .await
    .map_err(|_| "Could not check disk status.")?
    .map_err(String::from)
}
