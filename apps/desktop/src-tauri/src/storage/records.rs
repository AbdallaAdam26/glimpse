use super::{UNAVAILABLE, check_directory, existing};
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Error, ErrorKind, Write},
    path::Path,
};
use tempfile::NamedTempFile;

pub(crate) fn private(_meta: &fs::Metadata) -> io::Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if _meta.uid() != rustix::process::geteuid().as_raw() || _meta.mode() & 0o077 != 0 {
            return Err(Error::other("Local record storage must be private."));
        }
    }
    Ok(())
}

pub(crate) fn check_location(dir: &Path, path: &str, workspace: Option<&Path>) -> io::Result<()> {
    check_directory(dir).map_err(Error::other)?;
    let parent = dir
        .ancestors()
        .find(|p| p.exists())
        .ok_or_else(|| Error::other(UNAVAILABLE))?;
    let physical = parent
        .canonicalize()?
        .join(dir.strip_prefix(parent).unwrap());
    if Path::new(path).starts_with(&physical)
        || workspace.is_some_and(|root| physical.starts_with(root) || root.starts_with(&physical))
    {
        return Err(Error::other("Local records must be outside the workspace."));
    }
    Ok(())
}

#[must_use]
pub(crate) struct RecordLock(File);

impl RecordLock {
    pub(crate) fn metadata(&self) -> io::Result<fs::Metadata> {
        self.0.metadata()
    }
}

impl Drop for RecordLock {
    fn drop(&mut self) {
        let _ = self.0.unlock();
    }
}

pub(crate) fn lock(dir: &Path, busy: &'static str) -> io::Result<RecordLock> {
    lock_named(dir, ".lock", busy)
}

pub(crate) fn lock_record(dir: &Path, name: &str, busy: &'static str) -> io::Result<RecordLock> {
    if Path::new(name).file_name() != Some(name.as_ref()) || name.contains([':', '\\']) {
        return Err(Error::other(UNAVAILABLE));
    }
    lock_named(dir, &format!("{name}.lock"), busy)
}

fn lock_named(dir: &Path, name: &str, busy: &'static str) -> io::Result<RecordLock> {
    check_directory(dir).map_err(Error::other)?;
    let mut builder = fs::DirBuilder::new();
    let mut options = OpenOptions::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
        builder.mode(0o700);
        options.mode(0o600);
    }
    builder.recursive(true).create(dir)?;
    check_directory(dir).map_err(Error::other)?;
    let lock = match options
        .read(true)
        .write(true)
        .create_new(true)
        .open(dir.join(name))
    {
        Ok(file) => file,
        Err(e) if e.kind() == ErrorKind::AlreadyExists => existing(dir, name)
            .map_err(Error::other)?
            .ok_or_else(|| Error::other(UNAVAILABLE))?,
        Err(e) => return Err(e),
    };
    lock.try_lock().map_err(|_| Error::other(busy))?;
    Ok(RecordLock(lock))
}

pub(crate) fn replace(
    dir: &Path,
    name: &str,
    bytes: &[u8],
    verify: impl FnOnce() -> io::Result<()>,
) -> io::Result<()> {
    let mut staged = NamedTempFile::new_in(dir)?;
    staged.write_all(bytes)?;
    staged.as_file().sync_all()?;
    verify()?;
    staged
        .persist(dir.join(name))
        .map_err(|_| Error::other(UNAVAILABLE))?;
    Ok(())
}

#[cfg(all(test, unix))]
#[test]
fn duplicate_descriptors_do_not_extend_or_release_another_writers_lock() {
    let temp = tempfile::tempdir().unwrap();
    for named in [false, true] {
        let acquire = || {
            if named {
                lock_record(temp.path(), "record.json", "busy")
            } else {
                lock(temp.path(), "busy")
            }
        };
        let operation = acquire().unwrap();
        let duplicate = operation.0.try_clone().unwrap();
        assert!(matches!(acquire(), Err(err) if err.to_string() == "busy"));
        drop(operation);
        let next = acquire().unwrap();
        drop(duplicate);
        assert!(matches!(acquire(), Err(err) if err.to_string() == "busy"));
        drop(next);
        assert!(acquire().is_ok());
    }
}
