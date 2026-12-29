pub mod portable;

use super::ReaderSettings;
use crate::storage::{UNAVAILABLE, existing, records};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    io::{Error, Read},
    path::Path,
};

const FILE: &str = "reader-profiles.json";
const LIMIT: u64 = 11 * 1024;
const INVALID: &str = "Invalid reader profiles.";
const CONFLICT: &str = "Reader profiles changed. Reload them before saving.";
const BUSY: &str = "Reader profile storage unavailable or busy.";

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Profile {
    name: String,
    settings: ReaderSettings,
}

#[derive(Default, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Record {
    generation: u64,
    profiles: Vec<Profile>,
}

#[derive(Debug, Serialize)]
pub struct Snapshot {
    revision: String,
    profiles: Vec<Profile>,
}

fn shape(value: &Value) -> Result<(), &'static str> {
    let array = value.as_array().ok_or(INVALID)?;
    if array.len() > 12 || array.iter().any(|p| !p["settings"].is_object()) {
        return Err(INVALID);
    }
    Ok(())
}

fn validate(profiles: &[Profile]) -> Result<(), &'static str> {
    for (i, profile) in profiles.iter().enumerate() {
        let name = &profile.name;
        if name.trim() != name
            || !(1..=40).contains(&name.chars().count())
            || name.chars().any(char::is_control)
            || profiles[..i].iter().any(|p| p.name == *name)
        {
            return Err(INVALID);
        }
        profile.settings.validate()?;
    }
    Ok(())
}

fn revision(bytes: &[u8]) -> String {
    hex::encode(
        Sha256::new()
            .chain_update(FILE)
            .chain_update(bytes)
            .finalize(),
    )
}

fn read(dir: &Path) -> Result<(String, Record), &'static str> {
    let Some(file) = existing(dir, FILE)? else {
        return Ok((revision(&[]), Record::default()));
    };
    let mut bytes = Vec::new();
    file.take(LIMIT + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| UNAVAILABLE)?;
    if bytes.len() as u64 > LIMIT {
        return Err(INVALID);
    }
    let raw: Value = serde_json::from_slice(&bytes).map_err(|_| INVALID)?;
    shape(&raw["profiles"])?;
    let record: Record = serde_json::from_slice(&bytes).map_err(|_| INVALID)?;
    if record.generation == 0 {
        return Err(INVALID);
    }
    validate(&record.profiles)?;
    Ok((revision(&bytes), record))
}

pub fn load(dir: &Path) -> Result<Snapshot, &'static str> {
    let (revision, record) = read(dir)?;
    Ok(Snapshot {
        revision,
        profiles: record.profiles,
    })
}

pub fn save(dir: &Path, expected: &str, value: Value) -> Result<Snapshot, &'static str> {
    shape(&value)?;
    let mut profiles: Vec<Profile> = serde_json::from_value(value).map_err(|_| INVALID)?;
    for profile in &mut profiles {
        if profile.name.chars().any(char::is_control) {
            return Err(INVALID);
        }
        profile.name = profile.name.trim().to_owned();
    }
    validate(&profiles)?;
    let _lock = records::lock_record(dir, FILE, BUSY).map_err(|_| BUSY)?;
    let (current, previous) = read(dir)?;
    if expected != current {
        return Err(CONFLICT);
    }
    let record = Record {
        generation: previous.generation.checked_add(1).ok_or(INVALID)?,
        profiles,
    };
    let bytes = serde_json::to_vec(&record).map_err(|_| INVALID)?;
    if bytes.len() as u64 > LIMIT {
        return Err(INVALID);
    }
    records::replace(dir, FILE, &bytes, || {
        if read(dir).map_err(Error::other)?.0 != current {
            return Err(Error::other(CONFLICT));
        }
        Ok(())
    })
    .map_err(|_| "Could not save reader profiles. Reload before retrying.")?;
    Ok(Snapshot {
        revision: revision(&bytes),
        profiles: record.profiles,
    })
}

#[cfg(test)]
mod tests;
