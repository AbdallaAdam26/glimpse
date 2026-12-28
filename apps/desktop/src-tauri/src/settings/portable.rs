use crate::{new_file, storage};
use same_file::Handle;
use serde::Serialize;
use std::path::{Path, PathBuf};

const OUTPUT: &str = "Choose a new .json file in an existing folder.";

fn json_path(path: &Path) -> bool {
    path.extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
        && path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| !name.contains([':', '\\']))
}

fn open(path: &Path, input: &'static str) -> Result<Handle, &'static str> {
    let parent = path.parent().ok_or(input)?;
    let name = path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or(input)?;
    let file = storage::existing(parent, name)
        .map_err(|_| input)?
        .ok_or(input)?;
    Handle::from_file(file).map_err(|_| input)
}

pub(super) fn read(
    choose: impl FnOnce() -> Option<PathBuf>,
    limit: u64,
    input: &'static str,
) -> Result<Option<String>, &'static str> {
    let Some(path) = choose() else {
        return Ok(None);
    };
    if !json_path(&path) {
        return Err(input);
    }
    let file = open(&path, input)?;
    let text = glimpse_core::read_text(file.as_file(), limit).map_err(|_| input)?;
    if open(&path, input)? != file {
        return Err(input);
    }
    Ok(Some(text))
}

pub(super) fn write(
    value: &impl Serialize,
    choose: impl FnOnce() -> Option<PathBuf>,
    limit: u64,
    invalid: &'static str,
) -> Result<bool, &'static str> {
    let text = serde_json::to_string_pretty(value).map_err(|_| invalid)?;
    if text.len() as u64 > limit {
        return Err(invalid);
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
