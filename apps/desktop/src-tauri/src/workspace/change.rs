//! Creating, renaming and removing what the explorer shows. Nothing is ever replaced.

use super::{
    Workspace, platform, policy,
    scope::{Directory, Root},
};
use std::{
    io::{self, Error, ErrorKind},
    path::{Path, PathBuf},
};

/// Where something was, and where it is now.
pub struct Moved {
    pub from: PathBuf,
    pub to: PathBuf,
    pub from_relative: String,
    pub to_relative: String,
}

fn check_name(dir: &Directory, name: &str, directory: bool) -> io::Result<String> {
    if name.is_empty()
        || name.ends_with(['.', ' '])
        || name.contains(['/', '\\', ':'])
        || name.chars().any(char::is_control)
    {
        return Err(Error::other(
            "A name can’t contain / \\ or :, or end with a dot or a space.",
        ));
    }
    let relative = format!("{}{name}", dir.prefix);
    if policy::validate(&relative).is_err() || dir.rules.ignored(&relative, directory) {
        return Err(Error::other(format!(
            "Glimpse leaves names like “{name}” out of its list, so choose another one."
        )));
    }
    Ok(relative)
}

fn explain(error: Error, name: &str) -> Error {
    match error.kind() {
        ErrorKind::AlreadyExists => {
            Error::other(format!("There is already something called “{name}” here."))
        }
        ErrorKind::PermissionDenied => {
            Error::other("You don’t have permission to change this folder.")
        }
        ErrorKind::NotFound => Error::other("It moved or was deleted. Refresh the folder."),
        _ => error,
    }
}

/// Finds something the explorer shows, and whether it is a folder.
fn find<'a>(root: &Root, relative: &'a str) -> io::Result<(Directory, &'a str, bool)> {
    policy::validate(relative)?;
    let (parent, name) = relative.rsplit_once('/').unwrap_or(("", relative));
    let dir = root.resolve(parent)?;
    let directory =
        platform::directory(dir.file(), &dir.path, name).map_err(|error| explain(error, name))?;
    if directory {
        root.resolve(relative)?;
    } else {
        root.verified_file(relative)?;
    }
    Ok((dir, name, directory))
}

impl Workspace {
    pub(super) fn create(
        &self,
        id: &str,
        parent: &str,
        name: &str,
        directory: bool,
    ) -> io::Result<String> {
        let dir = self.current(id)?.resolve(parent)?;
        let relative = check_name(&dir, name, directory)?;
        platform::create(dir.file(), &dir.path, name, directory)
            .map_err(|error| explain(error, name))?;
        Ok(relative)
    }

    pub(super) fn rename(&self, id: &str, relative: &str, name: &str) -> io::Result<Moved> {
        let (dir, old, directory) = find(self.current(id)?, relative)?;
        let to_relative = check_name(&dir, name, directory)?;
        platform::rename(dir.file(), &dir.path, old, name).map_err(|error| explain(error, name))?;
        Ok(Moved {
            from: dir.path.join(old),
            to: dir.path.join(name),
            from_relative: relative.to_owned(),
            to_relative,
        })
    }

    /// Hands something over to be thrown away, and says where it was.
    pub(super) fn remove(
        &self,
        id: &str,
        relative: &str,
        discard: impl FnOnce(&Path) -> io::Result<()>,
    ) -> io::Result<PathBuf> {
        let (dir, name, _) = find(self.current(id)?, relative)?;
        let path = dir.path.join(name);
        discard(&path)?;
        Ok(path)
    }
}

#[cfg(target_os = "macos")]
pub fn trash(path: &Path) -> io::Result<()> {
    use objc2_foundation::{NSFileManager, NSString, NSURL};
    let path = path
        .to_str()
        .ok_or_else(|| Error::other("Path is not UTF-8."))?;
    let url = NSURL::fileURLWithPath(&NSString::from_str(path));
    NSFileManager::defaultManager()
        .trashItemAtURL_resultingItemURL_error(&url, None)
        .map_err(|error| Error::other(error.localizedDescription().to_string()))
}

#[cfg(not(target_os = "macos"))]
pub fn trash(_: &Path) -> io::Result<()> {
    Err(Error::other(
        "Glimpse can only move things to the Trash on a Mac.",
    ))
}
