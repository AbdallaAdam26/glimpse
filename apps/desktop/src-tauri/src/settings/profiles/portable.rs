use super::{Profile, validate};
use crate::{new_file, storage};
use same_file::Handle;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};

const VERSION: u8 = 1;
const LIMIT: u64 = crate::settings::storage::MAX_BYTES;
const INVALID: &str = "Expected a valid version 1 reading profile.";
const INPUT: &str = "Choose a regular, unlinked UTF-8 .json file up to 4 KiB.";
const OUTPUT: &str = "Choose a new .json file in an existing folder.";

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Portable {
    version: u8,
    profile: Profile,
}

fn json_path(path: &Path) -> bool {
    path.extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
        && path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| !name.contains([':', '\\']))
}

fn open(path: &Path) -> Result<Handle, &'static str> {
    let parent = path.parent().ok_or(INPUT)?;
    let name = path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or(INPUT)?;
    let file = storage::existing(parent, name)
        .map_err(|_| INPUT)?
        .ok_or(INPUT)?;
    Handle::from_file(file).map_err(|_| INPUT)
}

fn import(choose: impl FnOnce() -> Option<PathBuf>) -> Result<Option<Profile>, &'static str> {
    let Some(path) = choose() else {
        return Ok(None);
    };
    if !json_path(&path) {
        return Err(INPUT);
    }
    let file = open(&path)?;
    let text = glimpse_core::read_text(file.as_file(), LIMIT).map_err(|_| INPUT)?;
    if open(&path)? != file {
        return Err(INPUT);
    }
    let raw: Value = serde_json::from_str(&text).map_err(|_| INVALID)?;
    if !raw["profile"]["settings"].is_object() {
        return Err(INVALID);
    }
    let portable: Portable = serde_json::from_str(&text).map_err(|_| INVALID)?;
    if portable.version != VERSION {
        return Err(INVALID);
    }
    validate(std::slice::from_ref(&portable.profile))?;
    Ok(Some(portable.profile))
}

fn export(value: Value, choose: impl FnOnce() -> Option<PathBuf>) -> Result<bool, &'static str> {
    if !value["settings"].is_object() {
        return Err(INVALID);
    }
    let profile: Profile = serde_json::from_value(value).map_err(|_| INVALID)?;
    validate(std::slice::from_ref(&profile))?;
    let text = serde_json::to_string_pretty(&Portable {
        version: VERSION,
        profile,
    })
    .map_err(|_| INVALID)?;
    if text.len() as u64 > LIMIT {
        return Err(INVALID);
    }
    let Some(path) = choose() else {
        return Ok(false);
    };
    if !json_path(&path) {
        return Err(OUTPUT);
    }
    new_file::write(&path, &text, || Ok(())).map_err(|_| OUTPUT)?;
    Ok(true)
}

#[tauri::command]
pub async fn import_reader_profile() -> Result<Option<Profile>, &'static str> {
    tauri::async_runtime::spawn_blocking(|| {
        import(|| {
            rfd::FileDialog::new()
                .set_title("Import Reading Profile")
                .add_filter("Reading profile", &["json"])
                .pick_file()
        })
    })
    .await
    .map_err(|_| "Could not import reading profile.")?
}

#[tauri::command]
pub async fn export_reader_profile(profile: Value) -> Result<bool, &'static str> {
    tauri::async_runtime::spawn_blocking(move || {
        export(profile, || {
            rfd::FileDialog::new()
                .set_title("Export Reading Profile")
                .set_file_name("reading-profile.json")
                .add_filter("Reading profile", &["json"])
                .save_file()
        })
    })
    .await
    .map_err(|_| "Could not export reading profile.")?
}

#[cfg(test)]
mod tests;
