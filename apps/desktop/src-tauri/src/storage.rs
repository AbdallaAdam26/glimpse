pub(crate) mod records;

use std::{
    fs::{self, File, OpenOptions},
    io::ErrorKind,
    path::{Component, Path},
};

pub(crate) const UNAVAILABLE: &str = "Local storage unavailable.";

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
