use super::Error;
use std::{
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
};

#[cfg(target_os = "macos")]
pub(super) const APP: &str = "/Applications/OpenCode.app/Contents/Resources/opencode-cli";

pub(super) fn app_parent(target: &Path, path: &Path, meta: &std::fs::Metadata) -> bool {
    #[cfg(target_os = "macos")]
    return target == Path::new(APP)
        && path == Path::new("/Applications")
        && meta.is_dir()
        && meta.uid() == 0
        && meta.gid() == 80
        && meta.mode() & 0o7777 == 0o775;
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (target, path, meta);
        false
    }
}

#[derive(PartialEq)]
pub(super) struct Executable {
    location: PathBuf,
    resolved: PathBuf,
    device: u64,
    inode: u64,
    change: (i64, i64),
}

impl Executable {
    pub(super) fn discover() -> Result<Self, Error> {
        let home = home()?;
        [
            home.join(".local/bin/opencode"),
            home.join(".opencode/bin/opencode"),
            #[cfg(target_os = "macos")]
            PathBuf::from(APP),
            PathBuf::from("/opt/homebrew/bin/opencode"),
            PathBuf::from("/usr/local/bin/opencode"),
            PathBuf::from("/usr/bin/opencode"),
        ]
        .iter()
        .find_map(|path| Self::inspect(path).ok())
        .ok_or(Error::Unavailable)
    }

    pub(super) fn inspect(path: &Path) -> Result<Self, Error> {
        let resolved = path.canonicalize().map_err(|_| Error::Unavailable)?;
        let uid = rustix::process::geteuid().as_raw();
        for part in path.ancestors().chain(resolved.ancestors()) {
            let m = part.symlink_metadata().map_err(|_| Error::Unavailable)?;
            if m.uid() != uid && m.uid() != 0 {
                return Err(Error::Unavailable);
            }
            if m.is_symlink() || m.mode() & 0o022 == 0 || app_parent(&resolved, part, &m) {
                continue;
            }
            if !m.is_dir() || m.uid() != 0 || m.mode() & 0o1000 == 0 {
                return Err(Error::Unavailable);
            }
        }
        let meta = resolved
            .symlink_metadata()
            .map_err(|_| Error::Unavailable)?;
        if !meta.is_file() || meta.mode() & 0o111 == 0 || meta.mode() & 0o6000 != 0 {
            return Err(Error::Unavailable);
        }
        Ok(Self {
            location: path.to_owned(),
            resolved,
            device: meta.dev(),
            inode: meta.ino(),
            change: (meta.ctime(), meta.ctime_nsec()),
        })
    }

    pub(super) fn location(&self) -> &Path {
        &self.location
    }

    pub(super) fn verify(&self) -> Result<&Path, Error> {
        if &Self::inspect(&self.location)? != self {
            return Err(Error::Unavailable);
        }
        Ok(&self.resolved)
    }
}

pub(super) fn home() -> Result<PathBuf, Error> {
    std::env::home_dir()
        .filter(|p| p.is_absolute() && p.parent().is_some())
        .ok_or(Error::Unavailable)
}
