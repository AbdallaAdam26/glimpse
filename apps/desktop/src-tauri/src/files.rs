pub(crate) mod disk;

use crate::workspace::Moved;
use glimpse_core::{SOURCE_LIMIT, check_text, read_text};
use same_file::Handle;
use std::{
    fs::{self, OpenOptions},
    io::{self, Error, Read, Write},
    path::{Path, PathBuf},
    sync::Arc,
};
use tempfile::NamedTempFile;

const CONFLICT: &str = "File changed on disk.";
/// Every open file keeps a handle, and the system allows only so many.
const OPEN_LIMIT: usize = 40;

#[derive(serde::Serialize, Clone)]
pub struct Document {
    path: String,
    text: String,
}

/// An open file whose path changed because something was renamed.
#[derive(serde::Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Followed {
    from: String,
    path: String,
    relative_path: Option<String>,
}

struct Active {
    document: Arc<Document>,
    identity: Handle,
    workspace: Option<(String, String)>,
}

#[derive(Default)]
pub struct Session {
    active: Option<Active>,
    /// Files in other tabs. Only the active one can be read again or saved.
    parked: Vec<Active>,
    generation: u64,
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
    pub(crate) fn active_path(&self) -> Option<&str> {
        self.active
            .as_ref()
            .map(|active| active.document.path.as_str())
    }

    pub(crate) fn has(&self, path: &Path) -> bool {
        self.active
            .iter()
            .chain(&self.parked)
            .any(|open| Path::new(&open.document.path) == path)
    }

    pub(crate) fn active_workspace(&self) -> Option<(&str, &str)> {
        let (id, relative) = self.active.as_ref()?.workspace.as_ref()?;
        Some((id, relative))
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
        let open = || self.active.iter().chain(&self.parked);
        if open().count() >= OPEN_LIMIT && !open().any(|file| file.document.path == path) {
            return Err(Error::other("Too many files are open. Close a tab first."));
        }
        let text = read_text(identity.as_file(), SOURCE_LIMIT)?;
        Ok(self.activate(Document { path, text }, identity, workspace))
    }

    fn activate(
        &mut self,
        document: Document,
        identity: Handle,
        workspace: Option<(&str, &str)>,
    ) -> Document {
        self.parked
            .retain(|open| open.document.path != document.path);
        let replaced = self.active.replace(Active {
            document: Arc::new(document.clone()),
            identity,
            workspace: workspace.map(|(id, relative)| (id.to_owned(), relative.to_owned())),
        });
        self.parked
            .extend(replaced.filter(|open| open.document.path != document.path));
        self.generation += 1;
        document
    }

    /// Makes another open file the active one. It keeps the text it was opened with.
    pub fn switch(&mut self, path: &str) -> io::Result<()> {
        if self.active_path() == Some(path) {
            return Ok(());
        }
        let at = self
            .parked
            .iter()
            .position(|open| open.document.path == path)
            .ok_or_else(|| Error::other("Open this file first."))?;
        let next = self.parked.remove(at);
        self.parked.extend(self.active.replace(next));
        self.generation += 1;
        Ok(())
    }

    /// Follows a file or folder that was renamed, and says which open files that touched.
    pub(crate) fn follow(&mut self, moved: &Moved) -> Vec<Followed> {
        let mut followed = Vec::new();
        for open in self.active.iter_mut().chain(&mut self.parked) {
            let Ok(rest) = Path::new(&open.document.path).strip_prefix(&moved.from) else {
                continue;
            };
            // Joining nothing would end the path with a slash.
            let path = if rest.as_os_str().is_empty() {
                moved.to.clone()
            } else {
                moved.to.join(rest)
            };
            let Ok(path) = path.into_os_string().into_string() else {
                continue;
            };
            if let Some((_, relative)) = &mut open.workspace
                && let Some(rest) = relative.strip_prefix(&moved.from_relative)
            {
                *relative = format!("{}{rest}", moved.to_relative);
            }
            let document = Arc::make_mut(&mut open.document);
            followed.push(Followed {
                from: std::mem::replace(&mut document.path, path.clone()),
                path,
                relative_path: open
                    .workspace
                    .as_ref()
                    .map(|(_, relative)| relative.clone()),
            });
        }
        self.generation += 1;
        followed
    }

    /// Closes what was inside something that was removed.
    pub(crate) fn forget(&mut self, removed: &Path) -> Vec<String> {
        let gone: Vec<String> = self
            .active
            .iter()
            .chain(&self.parked)
            .map(|open| open.document.path.clone())
            .filter(|path| Path::new(path).starts_with(removed))
            .collect();
        for path in &gone {
            self.close(Some(path));
        }
        gone
    }

    /// Closes one file, or every file when no path is given.
    pub fn close(&mut self, path: Option<&str>) {
        let closing = |open: &Active| path.is_none_or(|path| open.document.path == path);
        self.parked.retain(|open| !closing(open));
        if self.active.take_if(|open| closing(open)).is_some() {
            self.generation += 1;
        }
    }

    pub(crate) fn active_identity(&self, path: &str) -> io::Result<&Handle> {
        self.active
            .as_ref()
            .filter(|active| active.document.path == path)
            .map(|active| &active.identity)
            .ok_or_else(|| Error::other("The requested path is not the active document."))
    }

    fn require_active(&mut self, path: &str) -> io::Result<&mut Active> {
        self.active
            .as_mut()
            .filter(|a| a.document.path == path)
            .ok_or_else(|| Error::other("Open this file first."))
    }

    pub fn save(&mut self, path: &str, original: &str, text: String) -> io::Result<()> {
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
            Arc::make_mut(&mut active.document).text = text;
        }
        self.generation += 1;
        Ok(())
    }
}

#[cfg(test)]
mod tests;
