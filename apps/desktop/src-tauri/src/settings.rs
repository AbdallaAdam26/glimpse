pub mod appearance;
mod display;
mod storage;

use display::ReaderDisplay;
use serde::{Deserialize, Serialize};
use std::path::Path;

const FILE: &str = "reader-settings.json";
const INVALID: &str = "Expected integer reading level 1–4, integer font size 12–24, optional valid display preferences and optional boolean blockSummaries.";

fn summaries_enabled_by_default() -> bool {
    true
}

fn is_true(value: &bool) -> bool {
    *value
}

#[derive(Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReaderSettings {
    default_level: u8,
    font_size: u8,
    #[serde(
        default,
        deserialize_with = "display::deserialize",
        skip_serializing_if = "ReaderDisplay::is_default"
    )]
    display: ReaderDisplay,
    #[serde(
        default = "summaries_enabled_by_default",
        skip_serializing_if = "is_true"
    )]
    block_summaries: bool,
}

impl Default for ReaderSettings {
    fn default() -> Self {
        Self {
            default_level: 3,
            font_size: 14,
            display: ReaderDisplay::default(),
            block_summaries: summaries_enabled_by_default(),
        }
    }
}

impl ReaderSettings {
    pub fn from_input(value: serde_json::Value) -> Result<Self, &'static str> {
        if !value.is_object() {
            return Err(INVALID);
        }
        serde_json::from_value(value).map_err(|_| INVALID)
    }

    fn validate(&self) -> Result<(), &'static str> {
        if !(1..=4).contains(&self.default_level) || !(12..=24).contains(&self.font_size) {
            return Err(INVALID);
        }
        Ok(())
    }
}

pub fn load(dir: &Path) -> Result<ReaderSettings, &'static str> {
    let settings: ReaderSettings = storage::load(dir, FILE, INVALID)?;
    settings.validate()?;
    Ok(settings)
}

pub fn save(dir: &Path, settings: ReaderSettings) -> Result<(), &'static str> {
    settings.validate()?;
    storage::save(dir, FILE, &settings)
}

#[cfg(test)]
mod tests;
