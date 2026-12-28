use super::Appearance;
use crate::settings::portable;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::PathBuf;

const VERSION: u8 = 1;
const LIMIT: u64 = 16 * 1024;
const INVALID: &str = "Expected a valid version 1 Glimpse theme.";
const INPUT: &str = "Choose a regular, unlinked UTF-8 .json file up to 16 KiB.";

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Theme {
    version: u8,
    appearance: Appearance,
}

fn import(choose: impl FnOnce() -> Option<PathBuf>) -> Result<Option<Appearance>, &'static str> {
    let Some(text) = portable::read(choose, LIMIT, INPUT)? else {
        return Ok(None);
    };
    let raw: Value = serde_json::from_str(&text).map_err(|_| INVALID)?;
    if !raw["appearance"].is_object() {
        return Err(INVALID);
    }
    let theme: Theme = serde_json::from_str(&text).map_err(|_| INVALID)?;
    if theme.version != VERSION {
        return Err(INVALID);
    }
    theme.appearance.checked().map(Some)
}

fn export(value: Value, choose: impl FnOnce() -> Option<PathBuf>) -> Result<bool, &'static str> {
    let theme = Theme {
        version: VERSION,
        appearance: Appearance::from_input(value)?,
    };
    portable::write(&theme, choose, LIMIT, INVALID)
}

#[tauri::command]
pub async fn import_appearance() -> Result<Option<Appearance>, &'static str> {
    tauri::async_runtime::spawn_blocking(|| {
        import(|| {
            rfd::FileDialog::new()
                .set_title("Import Glimpse Theme")
                .add_filter("Glimpse theme", &["json"])
                .pick_file()
        })
    })
    .await
    .map_err(|_| "Could not import Glimpse theme.")?
}

#[tauri::command]
pub async fn export_appearance(appearance: Value) -> Result<bool, &'static str> {
    tauri::async_runtime::spawn_blocking(move || {
        export(appearance, || {
            rfd::FileDialog::new()
                .set_title("Export Glimpse Theme")
                .set_file_name("glimpse-theme.json")
                .add_filter("Glimpse theme", &["json"])
                .save_file()
        })
    })
    .await
    .map_err(|_| "Could not export Glimpse theme.")?
}

#[cfg(test)]
mod tests;
