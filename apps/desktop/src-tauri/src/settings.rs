pub mod appearance;
mod storage;

use serde::{Deserialize, Serialize};
use std::path::Path;

const FILE: &str = "reader-settings.json";
const INVALID: &str = "Expected a reading level of 1–4 and a font size of 12–24, both integers.";

#[derive(Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReaderSettings {
    default_level: u8,
    font_size: u8,
}

impl Default for ReaderSettings {
    fn default() -> Self {
        Self {
            default_level: 3,
            font_size: 14,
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
