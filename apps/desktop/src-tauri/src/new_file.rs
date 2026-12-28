use crate::storage::check_directory;
use std::{
    fs::File,
    io::{self, Error, ErrorKind, Write},
    path::Path,
};
use tempfile::NamedTempFile;

const DESTINATION: &str = "Choose a new file in an existing folder.";

fn checked_parent(destination: &Path) -> io::Result<&Path> {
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
    Ok(parent)
}

pub(crate) fn empty(destination: &Path) -> io::Result<(String, File)> {
    let parent = checked_parent(destination)?;
    let name = destination
        .file_name()
        .ok_or_else(|| Error::other(DESTINATION))?;
    if parent.join(name).as_os_str() != destination.as_os_str() {
        return Err(Error::other(DESTINATION));
    }
    let physical = parent.canonicalize()?;
    let path = physical
        .join(name)
        .into_os_string()
        .into_string()
        .map_err(|_| Error::other("Path is not UTF-8."))?;
    let file = publish(Path::new(&path), "", || {
        check_directory(parent).map_err(|_| Error::other(DESTINATION))?;
        if parent.canonicalize()? != physical {
            return Err(Error::other(DESTINATION));
        }
        Ok(())
    })?;
    Ok((path, file))
}

pub(crate) fn write(
    destination: &Path,
    text: &str,
    verify: impl FnOnce() -> io::Result<()>,
) -> io::Result<()> {
    publish(destination, text, verify).map(drop)
}

fn publish(
    destination: &Path,
    text: &str,
    verify: impl FnOnce() -> io::Result<()>,
) -> io::Result<File> {
    let parent = checked_parent(destination)?;
    let mut staged = NamedTempFile::new_in(parent).map_err(|_| Error::other(DESTINATION))?;
    staged.write_all(text.as_bytes())?;
    staged.as_file().sync_all()?;
    verify()?;
    check_directory(parent).map_err(|_| Error::other(DESTINATION))?;
    staged
        .persist_noclobber(destination)
        .map_err(|_| Error::other(DESTINATION))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn late_collision_during_empty_file_publication_keeps_the_winner() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("new.py");
        let result = publish(&path, "", || fs::write(&path, "winner"));
        assert!(result.is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "winner");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }
}
