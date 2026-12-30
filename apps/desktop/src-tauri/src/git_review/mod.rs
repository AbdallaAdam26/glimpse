#[cfg(unix)]
mod repository;
#[cfg(unix)]
mod runner;
#[cfg(all(test, unix))]
mod tests;

use crate::files::Session;
use std::{path::Path, sync::Mutex};
use tauri::{AppHandle, Manager};

type ResultOf<T> = Result<T, &'static str>;
const BUSY: &str = "A file review is in progress. Try again.";
const STALE: &str = "The active file changed. Reopen it and try again.";

#[derive(Debug, serde::Serialize)]
pub struct Comparison {
    branch: Option<String>,
    commit: Option<String>,
    text: Option<String>,
}

fn compare(
    state: &Mutex<Session>,
    expected: &str,
    read: impl FnOnce(&Path) -> ResultOf<Comparison>,
) -> ResultOf<Comparison> {
    let validate = || -> ResultOf<u64> {
        let session = state.try_lock().map_err(|_| BUSY)?;
        session.verify_active(expected).map_err(|_| STALE)?;
        Ok(session.generation())
    };
    let generation = validate()?;
    let snapshot = read(Path::new(expected))?;
    if validate()? != generation {
        return Err(STALE);
    }
    Ok(snapshot)
}

#[tauri::command]
pub async fn compare_active_git(
    app: AppHandle,
    expected_path: String,
) -> Result<Comparison, String> {
    static REVIEW: Mutex<()> = Mutex::new(());
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = REVIEW.try_lock().map_err(|_| BUSY)?;
        compare(
            &app.state::<Mutex<Session>>(),
            &expected_path,
            repository::read,
        )
    })
    .await
    .map_err(|_| "Could not compare with HEAD.")?
    .map_err(String::from)
}

#[cfg(not(unix))]
mod repository {
    pub(super) fn read(_: &std::path::Path) -> super::ResultOf<super::Comparison> {
        Err("Local Git comparison requires a Unix system Git installation.")
    }
}
