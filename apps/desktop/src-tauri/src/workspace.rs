pub mod commands;
mod ignore;
mod imports;
#[cfg_attr(unix, path = "workspace/unix.rs")]
#[cfg_attr(windows, path = "workspace/windows.rs")]
mod platform;
mod policy;
mod scan;
mod scope;
mod search;

use crate::files::{Document, Session};
use glimpse_core::read_text;
use same_file::Handle;
use scope::Root;
use serde::Serialize;
use std::{
    io::{self, Error},
    path::PathBuf,
    sync::Arc,
};

const ATTACHMENT_LIMIT: u64 = 128 * 1024;
const PEEK_LIMIT: u64 = 512 * 1024;
const MAX_ENTRIES: usize = 200;
const MAX_EXAMINED: usize = 4096;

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

impl Peek {
    fn read(relative: &str, identity: Handle, limit: u64) -> io::Result<Self> {
        Ok(Self {
            relative_path: relative.to_owned(),
            text: read_text(identity.as_file(), limit)?,
        })
    }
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
    pub(crate) fn root_path(&self) -> Option<&std::path::Path> {
        self.root.as_ref().map(|root| root.path.as_path())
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

    fn with_verified_file<T>(
        &self,
        id: &str,
        relative: &str,
        read: impl FnOnce(PathBuf, Handle) -> io::Result<T>,
    ) -> io::Result<T> {
        let (path, identity) = self.current(id)?.verified_file(relative)?;
        read(path, identity)
    }

    fn open(&self, id: &str, relative: &str, session: &mut Session) -> io::Result<Document> {
        self.with_verified_file(id, relative, |path, identity| {
            session.open_verified(path, identity)
        })
    }

    fn peek(&self, id: &str, relative: &str) -> io::Result<Peek> {
        self.with_verified_file(id, relative, |_, identity| {
            Peek::read(relative, identity, PEEK_LIMIT)
        })
    }

    fn attachment(
        &self,
        id: &str,
        path: &str,
        relative: &str,
        session: &Session,
    ) -> io::Result<Peek> {
        let root = self.current(id)?;
        let (source, active) = root.verified_active(path, session)?;
        if relative == source {
            return Err(denied());
        }
        let (_, target) = root.verified_file(relative)?;
        if target == active {
            return Err(denied());
        }
        Peek::read(relative, target, ATTACHMENT_LIMIT)
    }
}

#[cfg(test)]
mod tests;
