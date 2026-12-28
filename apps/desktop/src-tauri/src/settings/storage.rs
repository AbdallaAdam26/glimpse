pub(super) use crate::storage::UNAVAILABLE;
use crate::storage::{check_directory, existing};
use serde::{Serialize, de::DeserializeOwned};
use std::{
    fs,
    io::{Read, Write},
    path::Path,
};
use tempfile::NamedTempFile;

pub(super) const MAX_BYTES: u64 = 4096;
const WRITE_ERROR: &str = "Could not save settings.";

pub(super) fn load<T: DeserializeOwned + Default>(
    dir: &Path,
    name: &str,
    invalid: &'static str,
) -> Result<T, &'static str> {
    let Some(file) = existing(dir, name)? else {
        return Ok(T::default());
    };
    let mut bytes = Vec::new();
    file.take(MAX_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| UNAVAILABLE)?;
    if bytes.len() as u64 > MAX_BYTES || !bytes.trim_ascii_start().starts_with(b"{") {
        return Err(invalid);
    }
    serde_json::from_slice(&bytes).map_err(|_| invalid)
}

pub(super) fn save(dir: &Path, name: &str, settings: &impl Serialize) -> Result<(), &'static str> {
    let bytes = serde_json::to_vec(settings).map_err(|_| WRITE_ERROR)?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err(WRITE_ERROR);
    }
    check_directory(dir)?;
    fs::create_dir_all(dir).map_err(|_| WRITE_ERROR)?;
    existing(dir, name)?;
    let mut staged = NamedTempFile::new_in(dir).map_err(|_| WRITE_ERROR)?;
    staged.write_all(&bytes).map_err(|_| WRITE_ERROR)?;
    staged.as_file().sync_all().map_err(|_| WRITE_ERROR)?;
    existing(dir, name)?;
    staged.persist(dir.join(name)).map_err(|_| WRITE_ERROR)?;
    Ok(())
}
