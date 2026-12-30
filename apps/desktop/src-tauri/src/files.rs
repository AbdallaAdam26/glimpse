pub(crate) mod create;
pub(crate) mod disk;

use crate::history::{History, Version};
use glimpse_core::{SOURCE_LIMIT, check_text, read_text};
use same_file::Handle;
use std::{
    fs::{self, OpenOptions},
    io::{self, Error, Read, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard},
};
use tempfile::NamedTempFile;

const CONFLICT: &str = "File changed on disk.";

#[derive(serde::Serialize, Clone)]
pub struct Document {
    path: String,
    text: String,
}

struct Active {
    document: Arc<Document>,
    identity: Handle,
    workspace: Option<(String, String)>,
}

#[derive(Default)]
pub struct Session {
    active: Option<Active>,
    history: History,
    generation: u64,
    source_read_only: bool,
}

fn regular_file(path: &Path, writable: bool) -> io::Result<Handle> {
    if !fs::symlink_metadata(path)?.is_file() || fs::canonicalize(path)? != path {
        return Err(Error::other("Expected a regular file at the opened path."));
    }
    let mut options = OpenOptions::new();
    options.read(true).write(writable);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }
    let file = options.open(path)?;
    if !file.metadata()?.is_file() {
        return Err(Error::other("Expected a regular file."));
    }
    Handle::from_file(file)
}

impl Session {
    pub(crate) fn opened_text(&self) -> Option<&str> {
        self.active
            .as_ref()
            .map(|active| active.document.text.as_str())
    }

    pub(crate) fn generation(&self) -> u64 {
        self.generation
    }

    pub(crate) fn active_workspace(&self) -> Option<(&str, &str)> {
        let (id, relative) = self.active.as_ref()?.workspace.as_ref()?;
        Some((id, relative))
    }

    pub fn source_read_only(&self) -> bool {
        self.source_read_only
    }

    pub fn set_source_read_only(&mut self, read_only: bool) -> bool {
        if self.source_read_only != read_only {
            self.source_read_only = read_only;
            self.generation += 1;
        }
        self.source_read_only
    }

    fn writable_session(state: &Mutex<Self>) -> io::Result<MutexGuard<'_, Self>> {
        let session = state
            .try_lock()
            .map_err(|_| Error::other("File operation in progress."))?;
        session.require_source_writable()?;
        Ok(session)
    }

    fn require_source_writable(&self) -> io::Result<()> {
        if self.source_read_only {
            return Err(Error::other(
                "Source is read-only. Disable read-only mode to save.",
            ));
        }
        Ok(())
    }

    pub fn open(&mut self, selection: Option<PathBuf>) -> io::Result<Option<Document>> {
        let Some(selected) = selection else {
            return Ok(None);
        };
        self.open_selection(selected).map(Some).map_err(|error| {
            use io::ErrorKind::{InvalidData, NotFound, PermissionDenied};
            let message = match error.kind() {
                InvalidData => "Choose a UTF-8 text file or convert a copy to UTF-8.",
                NotFound => "The file moved or was deleted. Choose it again.",
                PermissionDenied => "Check that you have permission to read this file.",
                _ => return error,
            };
            Error::new(error.kind(), message)
        })
    }

    fn open_selection(&mut self, selected: PathBuf) -> io::Result<Document> {
        let path = selected.canonicalize()?;
        let identity = regular_file(&path, false)?;
        self.open_verified(path, identity, None)
    }

    pub(crate) fn open_verified(
        &mut self,
        path: PathBuf,
        identity: Handle,
        workspace: Option<(&str, &str)>,
    ) -> io::Result<Document> {
        let path = path
            .into_os_string()
            .into_string()
            .map_err(|_| Error::other("Path is not UTF-8."))?;
        let text = read_text(identity.as_file(), SOURCE_LIMIT)?;
        Ok(self.activate(Document { path, text }, identity, workspace))
    }

    fn activate(
        &mut self,
        document: Document,
        identity: Handle,
        workspace: Option<(&str, &str)>,
    ) -> Document {
        if !self.active.as_ref().is_some_and(|active| {
            active.document.path == document.path && active.identity == identity
        }) {
            self.history.clear();
        }
        self.active = Some(Active {
            document: Arc::new(document.clone()),
            identity,
            workspace: workspace.map(|(id, relative)| (id.to_owned(), relative.to_owned())),
        });
        self.generation += 1;
        document
    }

    pub(crate) fn active_identity(&self, path: &str) -> io::Result<&Handle> {
        self.active
            .as_ref()
            .filter(|active| active.document.path == path)
            .map(|active| &active.identity)
            .ok_or_else(|| Error::other("The requested path is not the active document."))
    }

    pub(crate) fn verify_active(&self, path: &str) -> io::Result<()> {
        let active = self
            .active_identity(path)
            .map_err(|_| Error::other("Open this file first."))?;
        if &regular_file(Path::new(path), false).map_err(|_| Error::other(CONFLICT))? != active {
            return Err(Error::other(CONFLICT));
        }
        Ok(())
    }

    fn require_active(&mut self, path: &str) -> io::Result<&mut Active> {
        self.active
            .as_mut()
            .filter(|a| a.document.path == path)
            .ok_or_else(|| Error::other("Open this file first."))
    }

    pub fn list_history(&mut self, path: &str) -> io::Result<Vec<Version>> {
        self.require_active(path)?;
        Ok(self.history.list())
    }

    pub fn read_history(&mut self, path: &str, id: &str) -> io::Result<String> {
        self.require_active(path)?;
        self.history.read(id)
    }

    pub fn clear_history(&mut self, path: &str) -> io::Result<()> {
        self.require_active(path)?;
        self.history.clear();
        Ok(())
    }

    pub fn save(&mut self, path: &str, original: &str, text: String) -> io::Result<()> {
        self.require_source_writable()?;
        let active = self.require_active(path)?;
        if active.document.text != original {
            return Err(Error::other(CONFLICT));
        }
        check_text(&text, SOURCE_LIMIT)?;
        let path = Path::new(&active.document.path);
        let current = regular_file(path, true)?;
        if current != active.identity {
            return Err(Error::other(CONFLICT));
        }
        let file = current.as_file();
        file.try_lock()
            .map_err(|_| Error::other("Cannot lock file for saving."))?;
        let metadata = file.metadata()?;
        if metadata.permissions().readonly() {
            return Err(Error::other("File is read-only."));
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            if metadata.nlink() != 1 || metadata.mode() & 0o6000 != 0 {
                return Err(Error::other(
                    "Cannot safely replace hard-linked or set-ID files.",
                ));
            }
        }

        let mut staged = NamedTempFile::new_in(path.parent().unwrap())?;
        staged.write_all(text.as_bytes())?;
        staged.as_file().set_permissions(metadata.permissions())?;
        staged.as_file().sync_all()?;
        let next = Handle::from_file(staged.as_file().try_clone()?)?;

        let mut disk = Vec::new();
        file.take(original.len() as u64 + 1)
            .read_to_end(&mut disk)?;
        if disk != original.as_bytes() || regular_file(path, false)? != current {
            return Err(Error::other(CONFLICT));
        }
        staged.persist(path).map_err(|err| err.error)?;
        active.identity = next;
        if active.document.text != text {
            let previous = std::mem::replace(&mut Arc::make_mut(&mut active.document).text, text);
            self.history.record(previous);
        }
        self.generation += 1;
        Ok(())
    }
}

#[cfg(test)]
mod tests;
