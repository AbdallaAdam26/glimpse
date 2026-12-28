use super::{Profile, validate};
use crate::settings::portable;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::PathBuf;

const VERSION: u8 = 1;
const LIMIT: u64 = crate::settings::storage::MAX_BYTES;
const INVALID: &str = "Expected a valid version 1 reading profile.";
const INPUT: &str = "Choose a regular, unlinked UTF-8 .json file up to 4 KiB.";

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Portable {
    version: u8,
    profile: Profile,
}

fn import(choose: impl FnOnce() -> Option<PathBuf>) -> Result<Option<Profile>, &'static str> {
    let Some(text) = portable::read(choose, LIMIT, INPUT)? else {
        return Ok(None);
    };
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
    portable::write(
        &Portable {
            version: VERSION,
            profile,
        },
        choose,
        LIMIT,
        INVALID,
    )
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
