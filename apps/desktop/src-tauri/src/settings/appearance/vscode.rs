mod json;
mod tokens;

use super::{Palette, styles::Styles, valid_color};
use crate::settings::portable;
use serde::Serialize;
use serde_json::Value;
use std::path::PathBuf;

const LIMIT: u64 = 256 * 1024;
const INPUT: &str = "Choose a regular, unlinked UTF-8 .json file up to 256 KiB.";
const INVALID: &str = "Expected a strict JSON theme object with unique keys.";
const EMPTY: &str = "No supported VS Code theme colors or token styles found.";

const SURFACES: &[(&str, &[&str])] = &[
    ("bg", &["editor.background"]),
    ("panel", &["sideBar.background", "panel.background"]),
    ("ink", &["editor.foreground", "foreground"]),
    (
        "dim",
        &["descriptionForeground", "editorLineNumber.foreground"],
    ),
    (
        "line",
        &["panel.border", "sideBar.border", "editorGroup.border"],
    ),
    (
        "accent",
        &[
            "focusBorder",
            "textLink.foreground",
            "button.background",
            "editorCursor.foreground",
        ],
    ),
    (
        "selection",
        &["editor.selectionBackground", "selection.background"],
    ),
];

#[derive(Default, Serialize)]
pub struct Draft {
    colors: Palette,
    styles: Styles,
    skipped: usize,
}

fn color(value: &Value) -> Option<&str> {
    value.as_str().filter(|s| valid_color(s))
}

impl Draft {
    fn surfaces(&mut self, input: &Value) {
        let Some(colors) = input.as_object() else {
            self.skipped += 1;
            return;
        };
        for (key, names) in SURFACES {
            if let Some(value) = names
                .iter()
                .find_map(|name| colors.get(*name).and_then(color))
            {
                self.colors.0.insert((*key).into(), value.into());
            }
        }
        self.skipped += colors
            .iter()
            .filter(|(name, value)| {
                color(value).is_none()
                    || !SURFACES
                        .iter()
                        .any(|(_, names)| names.contains(&name.as_str()))
            })
            .count();
    }
}

fn parse(text: &str) -> Result<Draft, &'static str> {
    let input = json::parse(text).map_err(|_| INVALID)?;
    let theme = input.as_object().ok_or(INVALID)?;
    let mut draft = Draft::default();
    if let Some(colors) = theme.get("colors") {
        draft.surfaces(colors);
    }
    if let Some(tokens) = theme.get("tokenColors") {
        if let Some(rules) = tokens.as_array() {
            for rule in rules {
                if !draft.token_rule(rule) {
                    draft.skipped += 1;
                }
            }
        } else {
            draft.skipped += 1;
        }
    }
    draft.skipped += usize::from(theme.contains_key("include"));
    if let Some(semantic) = theme.get("semanticTokenColors") {
        draft.skipped += semantic.as_object().map_or(1, |colors| colors.len());
    }
    if draft.colors.0.is_empty() && draft.styles.is_empty() {
        return Err(EMPTY);
    }
    Ok(draft)
}

fn import(choose: impl FnOnce() -> Option<PathBuf>) -> Result<Option<Draft>, &'static str> {
    portable::read(choose, LIMIT, INPUT)?
        .as_deref()
        .map(parse)
        .transpose()
}

#[tauri::command]
pub async fn import_vscode_theme() -> Result<Option<Draft>, &'static str> {
    tauri::async_runtime::spawn_blocking(|| {
        import(|| {
            rfd::FileDialog::new()
                .set_title("Import VS Code Theme")
                .add_filter("VS Code theme", &["json"])
                .pick_file()
        })
    })
    .await
    .map_err(|_| "Could not import VS Code theme.")?
}

#[cfg(test)]
mod tests;
