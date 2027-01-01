use super::{Entry, denied, ignore::Rules, platform, policy};
use crate::files::Session;
use same_file::Handle;
use std::{fs::File, io, path::PathBuf, sync::Arc};

pub(super) struct Root {
    pub(super) path: PathBuf,
    identity: Handle,
}

#[derive(Clone)]
pub(super) struct Directory {
    pub path: PathBuf,
    handles: Vec<Arc<File>>,
    pub prefix: String,
    pub rules: Rules,
}

impl Directory {
    pub fn entry(&self, name: String) -> Option<Entry> {
        let relative_path = format!("{}{name}", self.prefix);
        policy::validate(&relative_path).ok()?;
        let directory = platform::directory(self.file(), &self.path, &name).ok()?;
        if self.rules.ignored(&relative_path, directory) {
            return None;
        }
        Some(Entry {
            name,
            relative_path,
            directory,
        })
    }

    pub fn descend(&mut self, name: &str) -> io::Result<()> {
        self.prefix.push_str(name);
        if self.rules.ignored(&self.prefix, true) {
            return Err(denied());
        }
        let next = platform::child(self.file(), &self.path, name, true)?;
        self.path.push(name);
        if self.path.canonicalize()? != self.path {
            return Err(denied());
        }
        self.prefix.push('/');
        self.rules.add(&next, &self.path, self.prefix.len())?;
        self.handles.push(Arc::new(next));
        Ok(())
    }

    pub fn file(&self) -> &File {
        self.handles.last().unwrap()
    }
}

#[cfg(unix)]
fn matches_selection(selected: &std::path::Path, canonical: &std::path::Path) -> bool {
    if selected == canonical {
        return true;
    }
    #[cfg(target_os = "macos")]
    for (alias, physical) in [
        ("/tmp", "/private/tmp"),
        ("/var", "/private/var"),
        ("/etc", "/private/etc"),
    ] {
        if let Ok(suffix) = selected.strip_prefix(alias) {
            return canonical
                .strip_prefix(physical)
                .is_ok_and(|rest| rest == suffix);
        }
    }
    false
}

impl Root {
    pub fn new(selected: PathBuf) -> io::Result<(Self, String)> {
        if !selected.is_absolute() || !selected.symlink_metadata()?.is_dir() {
            return Err(denied());
        }
        let path = selected.canonicalize()?;
        #[cfg(unix)]
        if !matches_selection(&selected, &path) {
            return Err(denied());
        }
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            if selected.symlink_metadata()?.file_attributes() & 0x400 != 0 {
                return Err(denied());
            }
        }
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .filter(|n| policy::allowed(n))
            .ok_or_else(denied)?
            .to_owned();
        let identity = Handle::from_file(platform::root(&path)?)?;
        Ok((Self { path, identity }, name))
    }

    pub fn relative(&self, path: &std::path::Path) -> io::Result<String> {
        let relative = path.strip_prefix(&self.path).map_err(|_| denied())?;
        let value = relative.to_str().ok_or_else(denied)?;
        Ok(value.replace(std::path::MAIN_SEPARATOR, "/"))
    }

    pub fn verified_root(&self) -> io::Result<File> {
        let unavailable =
            |_| io::Error::other("The workspace folder is unavailable. Choose the folder again.");
        let file = platform::root(&self.path).map_err(unavailable)?;
        if Handle::from_file(file.try_clone()?)? != self.identity
            || self.path.canonicalize().map_err(unavailable)? != self.path
        {
            return Err(io::Error::other(
                "The workspace folder changed. Choose the folder again.",
            ));
        }
        Ok(file)
    }

    pub fn verified_active(&self, path: &str, session: &Session) -> io::Result<(String, Handle)> {
        let active = session.active_identity(path)?;
        let relative = self.relative(std::path::Path::new(path))?;
        let (_, identity) = self.verified_file(&relative)?;
        if &identity != active {
            return Err(denied());
        }
        Ok((relative, identity))
    }

    pub fn verified_file(&self, relative: &str) -> io::Result<(PathBuf, Handle)> {
        policy::validate(relative)?;
        let (parent, name) = relative.rsplit_once('/').unwrap_or(("", relative));
        let dir = self.resolve(parent)?;
        if dir.rules.ignored(relative, false) {
            return Err(denied());
        }
        let file = platform::child(dir.file(), &dir.path, name, false)?;
        let path = dir.path.join(name);
        let identity = Handle::from_file(file)?;
        if path.canonicalize()? != path {
            return Err(denied());
        }
        Ok((path, identity))
    }

    pub fn resolve(&self, relative: &str) -> io::Result<Directory> {
        if !relative.is_empty() {
            policy::validate(relative)?;
        }
        let file = self.verified_root()?;
        let mut dir = Directory {
            path: self.path.clone(),
            handles: vec![Arc::new(file)],
            prefix: String::new(),
            rules: Rules::default(),
        };
        dir.rules.add(&dir.handles[0], &dir.path, 0)?;
        for name in relative.split('/').filter(|n| !n.is_empty()) {
            dir.descend(name)?;
        }
        Ok(dir)
    }
}
