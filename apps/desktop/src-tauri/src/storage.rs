use serde::{Serialize, de::DeserializeOwned};
use std::{
    fs::{self, File, OpenOptions},
    io::{ErrorKind, Read, Write},
    path::{Component, Path},
};
use tempfile::NamedTempFile;

pub(crate) const UNAVAILABLE: &str = "Local storage unavailable.";
const WRITE_ERROR: &str = "Could not save settings.";
const MAX_BYTES: u64 = 64 * 1024;

fn redirected(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        meta.file_attributes() & 0x400 != 0
    }
    #[cfg(unix)]
    meta.is_symlink()
}

pub(crate) fn check_directory(dir: &Path) -> Result<(), &'static str> {
    if !dir.is_absolute() || dir.components().any(|c| c == Component::ParentDir) {
        return Err(UNAVAILABLE);
    }
    for path in dir.ancestors().collect::<Vec<_>>().into_iter().rev() {
        #[cfg(target_os = "macos")]
        if path == Path::new("/var") || path == Path::new("/tmp") {
            continue;
        }
        match path.symlink_metadata() {
            Ok(meta) if meta.is_dir() && !redirected(&meta) => (),
            Err(err) if err.kind() == ErrorKind::NotFound => break,
            _ => return Err(UNAVAILABLE),
        }
    }
    Ok(())
}

pub(crate) fn existing(dir: &Path, name: &str) -> Result<Option<File>, &'static str> {
    if Path::new(name).file_name() != Some(name.as_ref()) {
        return Err(UNAVAILABLE);
    }
    check_directory(dir)?;
    let path = dir.join(name);
    match path.symlink_metadata() {
        Ok(meta) if meta.is_file() && !redirected(&meta) => (),
        Err(err) if err.kind() == ErrorKind::NotFound => return Ok(None),
        _ => return Err(UNAVAILABLE),
    }
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        options.custom_flags(0x00200000);
    }
    let file = options.open(path).map_err(|_| UNAVAILABLE)?;
    let meta = file.metadata().map_err(|_| UNAVAILABLE)?;
    #[cfg(unix)]
    let links = std::os::unix::fs::MetadataExt::nlink(&meta);
    #[cfg(windows)]
    let links = winapi_util::file::information(&file)
        .map_err(|_| UNAVAILABLE)?
        .number_of_links();
    if !meta.is_file() || redirected(&meta) || links != 1 {
        return Err(UNAVAILABLE);
    }
    Ok(Some(file))
}

/// Reads a small settings file. A missing or damaged one counts as empty, so it can't block the app.
pub(crate) fn load<T: DeserializeOwned + Default>(
    dir: &Path,
    name: &str,
) -> Result<T, &'static str> {
    load_up_to(dir, name, MAX_BYTES)
}

pub(crate) fn load_up_to<T: DeserializeOwned + Default>(
    dir: &Path,
    name: &str,
    limit: u64,
) -> Result<T, &'static str> {
    let Some(file) = existing(dir, name)? else {
        return Ok(T::default());
    };
    let mut bytes = Vec::new();
    file.take(limit)
        .read_to_end(&mut bytes)
        .map_err(|_| UNAVAILABLE)?;
    Ok(serde_json::from_slice(&bytes).unwrap_or_default())
}

pub(crate) fn save(dir: &Path, name: &str, value: &impl Serialize) -> Result<(), &'static str> {
    save_up_to(dir, name, value, MAX_BYTES)
}

pub(crate) fn save_up_to(
    dir: &Path,
    name: &str,
    value: &impl Serialize,
    limit: u64,
) -> Result<(), &'static str> {
    let bytes = serde_json::to_vec(value).map_err(|_| WRITE_ERROR)?;
    if bytes.len() as u64 > limit {
        return Err(WRITE_ERROR);
    }
    check_directory(dir)?;
    fs::create_dir_all(dir).map_err(|_| WRITE_ERROR)?;
    existing(dir, name)?;
    let mut staged = NamedTempFile::new_in(dir).map_err(|_| WRITE_ERROR)?;
    staged.write_all(&bytes).map_err(|_| WRITE_ERROR)?;
    staged.as_file().sync_all().map_err(|_| WRITE_ERROR)?;
    staged.persist(dir.join(name)).map_err(|_| WRITE_ERROR)?;
    Ok(())
}
