mod change;
pub mod commands;
mod edit;
mod ignore;
mod imports;
#[cfg_attr(unix, path = "workspace/unix.rs")]
#[cfg_attr(windows, path = "workspace/windows.rs")]
mod platform;
mod policy;
mod recent;
mod scan;
mod scope;
mod search;

pub(crate) use change::Moved;

use crate::files::{Document, Session};
use glimpse_core::read_text;
use same_file::Handle;
use scope::Root;
use serde::Serialize;
use std::{
    fs::File,
    io::{self, Error},
    path::PathBuf,
    sync::Arc,
};

pub(crate) const PEEK_LIMIT: u64 = 512 * 1024;
const MAX_ENTRIES: usize = 200;
const MAX_EXAMINED: usize = 4096;

/// Files whose names suggest keys or passwords stay out of the explorer and out of AI requests.
pub(crate) fn sendable(name: &str) -> bool {
    policy::allowed(name)
}

/// Whether the explorer would show a file with this path.
pub(crate) fn listed(relative: &str) -> bool {
    policy::validate(relative).is_ok()
}

#[derive(Serialize)]
pub struct Selection {
    name: String,
    id: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    name: String,
    relative_path: String,
    directory: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Peek {
    relative_path: String,
    text: String,
}

#[derive(Default, Serialize)]
pub struct Listing {
    entries: Vec<Entry>,
    truncated: bool,
}

#[derive(Default)]
pub struct Workspace {
    root: Option<Arc<Root>>,
    generation: u64,
}

fn denied() -> Error {
    Error::other("Workspace path unavailable or excluded.")
}

impl Workspace {
    pub(crate) fn granted_path(&self, id: &str) -> io::Result<&std::path::Path> {
        self.current(id).map(|root| root.path.as_path())
    }

    fn select(&mut self, selection: Option<PathBuf>) -> io::Result<Option<Selection>> {
        let Some(selected) = selection else {
            return Ok(None);
        };
        let (root, name) = Root::new(selected)?;
        self.generation += 1;
        self.root = Some(Arc::new(root));
        Ok(Some(Selection {
            name,
            id: self.generation.to_string(),
        }))
    }

    fn current(&self, id: &str) -> io::Result<&Arc<Root>> {
        self.root
            .as_ref()
            .filter(|_| self.generation.to_string() == id)
            .ok_or_else(|| Error::other("Select the workspace again."))
    }

    fn list(&self, id: &str, relative: &str) -> io::Result<Listing> {
        let dir = self.current(id)?.resolve(relative)?;
        let mut result = Listing::default();
        for (index, item) in platform::names(dir.file(), &dir.path)?.enumerate() {
            if index == MAX_EXAMINED {
                result.truncated = true;
                break;
            }
            let Some(entry) = dir.entry(item?) else {
                continue;
            };
            if result.entries.len() == MAX_ENTRIES {
                result.truncated = true;
                break;
            }
            result.entries.push(entry);
        }
        result.entries.sort_unstable_by(|a, b| {
            b.directory
                .cmp(&a.directory)
                .then_with(|| a.name.cmp(&b.name))
        });
        Ok(result)
    }

    pub(crate) fn verified_file(&self, id: &str, relative: &str) -> io::Result<(PathBuf, Handle)> {
        self.current(id)?.verified_file(relative)
    }

    fn open(&self, id: &str, relative: &str, session: &mut Session) -> io::Result<Document> {
        let (path, identity) = self.verified_file(id, relative).map_err(|error| {
            if error.kind() == io::ErrorKind::NotFound {
                Error::new(
                    error.kind(),
                    "The file moved or was deleted. Choose another file.",
                )
            } else {
                error
            }
        })?;
        session.open_verified(path, identity, Some((id, relative)))
    }

    fn peek(&self, id: &str, relative: &str) -> io::Result<Peek> {
        self.peek_with(id, relative, read_text)
    }

    fn peek_with(
        &self,
        id: &str,
        relative: &str,
        read: impl FnOnce(&File, u64) -> io::Result<String>,
    ) -> io::Result<Peek> {
        let (_, identity) = self.verified_file(id, relative)?;
        let text = read(identity.as_file(), PEEK_LIMIT)?;
        let (_, current) = self.verified_file(id, relative)?;
        if current != identity {
            return Err(denied());
        }
        Ok(Peek {
            relative_path: relative.to_owned(),
            text,
        })
    }
}

#[cfg(test)]
mod tests;
