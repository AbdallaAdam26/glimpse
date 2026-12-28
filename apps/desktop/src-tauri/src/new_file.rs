use crate::storage::check_directory;
use std::{
    io::{self, Error, ErrorKind, Write},
    path::Path,
};
use tempfile::NamedTempFile;

const DESTINATION: &str = "Choose a new file in an existing folder.";

pub(crate) fn write(
    destination: &Path,
    text: &str,
    verify: impl FnOnce() -> io::Result<()>,
) -> io::Result<()> {
    let parent = destination
        .parent()
        .ok_or_else(|| Error::other(DESTINATION))?;
    check_directory(parent).map_err(|_| Error::other(DESTINATION))?;
    if destination
        .file_name()
        .is_none_or(|name| name.to_string_lossy().contains([':', '\\']))
        || !matches!(destination.symlink_metadata(), Err(err) if err.kind() == ErrorKind::NotFound)
    {
        return Err(Error::other(DESTINATION));
    }
    let mut staged = NamedTempFile::new_in(parent).map_err(|_| Error::other(DESTINATION))?;
    staged.write_all(text.as_bytes())?;
    staged.as_file().sync_all()?;
    verify()?;
    check_directory(parent).map_err(|_| Error::other(DESTINATION))?;
    staged
        .persist_noclobber(destination)
        .map_err(|_| Error::other(DESTINATION))?;
    Ok(())
}
