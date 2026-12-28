use super::{denied, ignore::Rules, platform, policy};
use same_file::Handle;
use std::{fs::File, io, path::PathBuf};

pub(super) struct Root {
    pub(super) path: PathBuf,
    identity: Handle,
}

pub(super) struct Directory {
    pub path: PathBuf,
    handles: Vec<File>,
    pub prefix: String,
    pub rules: Rules,
}

impl Directory {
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

    pub fn resolve(&self, relative: &str) -> io::Result<Directory> {
        if !relative.is_empty() {
            policy::validate(relative)?;
        }
        let file = platform::root(&self.path)?;
        if Handle::from_file(file.try_clone()?)? != self.identity
            || self.path.canonicalize()? != self.path
        {
            return Err(denied());
        }
        let mut dir = Directory {
            path: self.path.clone(),
            handles: vec![file],
            prefix: String::new(),
            rules: Rules::default(),
        };
        dir.rules.add(&dir.handles[0], &dir.path, 0)?;
        for name in relative.split('/').filter(|n| !n.is_empty()) {
            dir.prefix.push_str(name);
            if dir.rules.ignored(&dir.prefix, true) {
                return Err(denied());
            }
            let next = platform::child(dir.file(), &dir.path, name, true)?;
            dir.path.push(name);
            if dir.path.canonicalize()? != dir.path {
                return Err(denied());
            }
            dir.prefix.push('/');
            dir.rules.add(&next, &dir.path, dir.prefix.len())?;
            dir.handles.push(next);
        }
        Ok(dir)
    }
}
