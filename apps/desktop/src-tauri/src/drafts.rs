//! Unsaved edits, kept so a crash doesn't lose them. They stay on this computer and go once saved.

use crate::{
    commands::config_dir, files::Session, storage, tools::blocking,
    workspace::commands::WorkspaceState,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{self, Error},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager};

/// Room for the largest file twice, as it was and as it is, with some to spare for how it is written down.
const LIMIT: u64 = 5 * glimpse_core::SOURCE_LIMIT;

#[derive(Serialize, Deserialize, Default, Debug, PartialEq)]
pub struct Draft {
    path: PathBuf,
    /// What the file held when it was opened.
    original: String,
    text: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Waiting {
    path: String,
    relative_path: String,
    original: String,
    text: String,
}

fn name(path: &Path) -> String {
    let digest = Sha256::digest(path.as_os_str().as_encoded_bytes());
    hex::encode(digest) + ".json"
}

fn keep(dir: &Path, draft: &Draft) -> Result<(), &'static str> {
    storage::save_up_to(dir, &name(&draft.path), draft, LIMIT)
}

fn drop_draft(dir: &Path, path: &Path) {
    let _ = fs::remove_file(dir.join(name(path)));
}

fn inside(dir: &Path, root: &Path) -> Vec<Draft> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            let draft: Draft = storage::load_up_to(dir, &name, LIMIT).ok()?;
            draft.path.starts_with(root).then_some(draft)
        })
        .collect()
}

fn folder(app: &AppHandle) -> io::Result<PathBuf> {
    Ok(config_dir(app).map_err(Error::other)?.join("drafts"))
}

#[tauri::command]
pub async fn keep_draft(
    app: AppHandle,
    path: String,
    original: String,
    text: String,
) -> Result<(), String> {
    blocking(app, move |app| {
        let open = app
            .state::<Mutex<Session>>()
            .lock()
            .is_ok_and(|session| session.has(Path::new(&path)));
        if !open {
            return Err(Error::other("Open this file first."));
        }
        let path = path.into();
        keep(
            &folder(app)?,
            &Draft {
                path,
                original,
                text,
            },
        )
        .map_err(Error::other)
    })
    .await
}

#[tauri::command]
pub async fn drop_drafts(app: AppHandle, paths: Vec<String>) -> Result<(), String> {
    blocking(app, move |app| {
        let dir = folder(app)?;
        for path in &paths {
            drop_draft(&dir, Path::new(path));
        }
        Ok(())
    })
    .await
}

/// Edits left behind in the open folder.
#[tauri::command]
pub async fn waiting_drafts(app: AppHandle, id: String) -> Result<Vec<Waiting>, String> {
    blocking(app, move |app| {
        let root = app
            .state::<WorkspaceState>()
            .read()?
            .granted_path(&id)?
            .to_owned();
        Ok(inside(&folder(app)?, &root)
            .into_iter()
            .filter_map(|draft| {
                let relative = draft.path.strip_prefix(&root).ok()?.to_str()?;
                Some(Waiting {
                    path: draft.path.to_str()?.to_owned(),
                    relative_path: relative.replace(std::path::MAIN_SEPARATOR, "/"),
                    original: draft.original,
                    text: draft.text,
                })
            })
            .collect())
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn drafts_wait_in_their_folder_until_dropped() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().canonicalize().unwrap();
        let dir = root.join("config/drafts");
        let draft = |path: &str| Draft {
            path: root.join(path),
            original: "old".into(),
            text: "x".repeat(100_000),
        };
        assert!(inside(&dir, &root).is_empty());
        keep(&dir, &draft("app/a.ts")).unwrap();
        keep(&dir, &draft("other/b.ts")).unwrap();
        assert_eq!(inside(&dir, &root.join("app")), [draft("app/a.ts")]);
        drop_draft(&dir, &root.join("app/a.ts"));
        assert!(inside(&dir, &root.join("app")).is_empty());
        assert_eq!(inside(&dir, &root).len(), 1);
    }
}
