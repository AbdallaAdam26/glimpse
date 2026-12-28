use super::{Session, WorkspaceState, access, model, store::Store};
use crate::storage::check_directory;
use same_file::Handle;
use std::{
    io::{self, Error, ErrorKind, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tempfile::NamedTempFile;

const DESTINATION: &str = "Choose a new .md file in an existing folder.";
const BUSY: &str = "File operation in progress.";

pub(super) fn run(
    session: &Mutex<Session>,
    workspace: &WorkspaceState,
    data: &Path,
    path: &str,
    revision: &str,
    choose: impl FnOnce() -> Option<PathBuf>,
) -> io::Result<bool> {
    let (identity, snapshot) = {
        let session = session.try_lock().map_err(|_| Error::other(BUSY))?;
        let workspace = workspace.read()?;
        let snapshot = access(&session, path, data, workspace.root_path(), None)?;
        if snapshot.revision != revision {
            return Err(Error::other("Notes changed. Reload notes and try again."));
        }
        if snapshot.notes.is_empty() {
            return Err(Error::other("There are no saved notes to export."));
        }
        let active = session.active_identity(path)?;
        (Handle::from_file(active.as_file().try_clone()?)?, snapshot)
    };

    let Some(destination) = choose() else {
        return Ok(false);
    };
    let markdown = model::render(&snapshot.notes);
    let session = session.try_lock().map_err(|_| Error::other(BUSY))?;
    session.verify_active(path)?;
    if session.active_identity(path)? != &identity {
        return Err(Error::other(
            "Document changed. Reopen notes and try again.",
        ));
    }
    let workspace = workspace.read()?;
    let store = Store::new(data, path, workspace.root_path())?;
    let _lock = store.lock()?;
    store.check_revision(revision)?;
    write_new(&destination, &markdown, || {
        session.verify_active(path)?;
        store.check_revision(revision)
    })?;
    Ok(true)
}

fn write_new(
    destination: &Path,
    markdown: &str,
    verify: impl FnOnce() -> io::Result<()>,
) -> io::Result<()> {
    let parent = destination
        .parent()
        .ok_or_else(|| Error::other(DESTINATION))?;
    check_directory(parent).map_err(|_| Error::other(DESTINATION))?;
    if destination.extension().is_none_or(|ext| ext != "md")
        || destination
            .file_name()
            .is_none_or(|name| name.to_string_lossy().contains([':', '\\']))
        || !matches!(destination.symlink_metadata(), Err(err) if err.kind() == ErrorKind::NotFound)
    {
        return Err(Error::other(DESTINATION));
    }
    let mut staged = NamedTempFile::new_in(parent).map_err(|_| Error::other(DESTINATION))?;
    staged.write_all(markdown.as_bytes())?;
    staged.as_file().sync_all()?;
    verify()?;
    check_directory(parent).map_err(|_| Error::other(DESTINATION))?;
    staged
        .persist_noclobber(destination)
        .map_err(|_| Error::other(DESTINATION))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn late_collision_or_failed_verification_leaves_no_partial_export() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("result.md");
        assert!(write_new(&target, "draft", || Err(Error::other("changed"))).is_err());
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
        assert!(write_new(&target, "draft", || fs::write(&target, "winner")).is_err());
        assert_eq!(fs::read_to_string(&target).unwrap(), "winner");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[cfg(unix)]
    #[test]
    fn linked_parent_and_dangling_destination_are_rejected() {
        use std::os::unix::fs::symlink;
        let dir = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        symlink(outside.path(), dir.path().join("alias")).unwrap();
        symlink(outside.path().join("new.md"), dir.path().join("link.md")).unwrap();
        for name in ["alias/new.md", "link.md"] {
            assert!(write_new(&dir.path().join(name), "draft", || Ok(())).is_err());
        }
        assert_eq!(fs::read_dir(outside.path()).unwrap().count(), 0);
    }
}
