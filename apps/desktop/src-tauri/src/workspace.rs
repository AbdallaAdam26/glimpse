pub mod commands;
mod ignore;
mod imports;
#[cfg_attr(unix, path = "workspace/unix.rs")]
#[cfg_attr(windows, path = "workspace/windows.rs")]
mod platform;
mod policy;
mod scope;

use crate::files::{Document, Session, read_text};
use same_file::Handle;
use scope::Root;
use serde::Serialize;
use std::{
    io::{self, Error},
    path::PathBuf,
};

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

#[derive(Default, Serialize)]
pub struct Listing {
    entries: Vec<Entry>,
    truncated: bool,
}

#[derive(Default)]
pub struct Workspace {
    root: Option<Root>,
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
        self.root = Some(root);
        Ok(Some(Selection {
            name,
            id: self.generation.to_string(),
        }))
    }

    fn current(&self, id: &str) -> io::Result<&Root> {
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
            let name = item?;
            let relative_path = format!("{}{name}", dir.prefix);
            if policy::validate(&relative_path).is_err() {
                continue;
            }
            let Ok(directory) = platform::directory(dir.file(), &dir.path, &name) else {
                continue;
            };
            if dir.rules.ignored(&relative_path, directory) {
                continue;
            }
            if result.entries.len() == MAX_ENTRIES {
                result.truncated = true;
                break;
            }
            result.entries.push(Entry {
                name,
                relative_path,
                directory,
            });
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
        let root = self.current(id)?;
        policy::validate(relative)?;
        let (parent, name) = relative.rsplit_once('/').unwrap_or(("", relative));
        let dir = root.resolve(parent)?;
        if dir.rules.ignored(relative, false) {
            return Err(denied());
        }
        let file = platform::child(dir.file(), &dir.path, name, false)?;
        let path = dir.path.join(name);
        let identity = Handle::from_file(file)?;
        if path.canonicalize()? != path {
            return Err(denied());
        }
        read(path, identity)
    }

    fn open(&self, id: &str, relative: &str, session: &mut Session) -> io::Result<Document> {
        self.with_verified_file(id, relative, |path, identity| {
            session.open_verified(path, identity)
        })
    }

    fn peek(&self, id: &str, relative: &str) -> io::Result<Peek> {
        self.with_verified_file(id, relative, |_, identity| {
            Ok(Peek {
                relative_path: relative.to_owned(),
                text: read_text(&identity, PEEK_LIMIT)?,
            })
        })
    }
}

#[cfg(test)]
mod tests;
