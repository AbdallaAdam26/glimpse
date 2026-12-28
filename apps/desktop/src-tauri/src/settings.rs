use serde::{Deserialize, Serialize};
use std::{
    fs::{self, OpenOptions},
    io::{ErrorKind, Read, Write},
    path::Path,
};
use tempfile::NamedTempFile;

const FILE: &str = "reader-settings.json";
const MAX_BYTES: u64 = 4096;
const INVALID: &str = "Expected a reading level of 1–4 and a font size of 12–24, both integers.";
const UNAVAILABLE: &str = "Reader settings storage unavailable.";
const WRITE_ERROR: &str = "Could not save reader settings.";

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

fn exists(dir: &Path) -> Result<bool, &'static str> {
    match dir.symlink_metadata() {
        Ok(meta) if meta.is_dir() => {}
        Err(err) if err.kind() == ErrorKind::NotFound => return Ok(false),
        _ => return Err(UNAVAILABLE),
    }
    match dir.join(FILE).symlink_metadata() {
        Ok(meta) if meta.is_file() => Ok(true),
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(false),
        _ => Err(UNAVAILABLE),
    }
}

pub fn load(dir: &Path) -> Result<ReaderSettings, &'static str> {
    if !exists(dir)? {
        return Ok(ReaderSettings::default());
    }
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }
    let mut bytes = Vec::new();
    options
        .open(dir.join(FILE))
        .map_err(|_| UNAVAILABLE)?
        .take(MAX_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| UNAVAILABLE)?;
    if bytes.len() as u64 > MAX_BYTES || !bytes.trim_ascii_start().starts_with(b"{") {
        return Err(INVALID);
    }
    let settings: ReaderSettings = serde_json::from_slice(&bytes).map_err(|_| INVALID)?;
    settings.validate()?;
    Ok(settings)
}

pub fn save(dir: &Path, settings: ReaderSettings) -> Result<(), &'static str> {
    settings.validate()?;
    let bytes = serde_json::to_vec(&settings).map_err(|_| WRITE_ERROR)?;
    fs::create_dir_all(dir).map_err(|_| WRITE_ERROR)?;
    exists(dir)?;
    let mut staged = NamedTempFile::new_in(dir).map_err(|_| WRITE_ERROR)?;
    staged.write_all(&bytes).map_err(|_| WRITE_ERROR)?;
    staged.as_file().sync_all().map_err(|_| WRITE_ERROR)?;
    staged.persist(dir.join(FILE)).map_err(|_| WRITE_ERROR)?;
    Ok(())
}

#[cfg(test)]
mod tests;
