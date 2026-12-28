use super::rules::Rules;
use glimpse_core::{SOURCE_LIMIT, read_text};
use rustix::fs::{self, AtFlags, Dir, FileType, Mode, OFlags, Stat};
use std::{
    fs::File,
    io,
    path::{Path, PathBuf},
};

const FLAGS: OFlags = OFlags::RDONLY
    .union(OFlags::NOFOLLOW)
    .union(OFlags::NONBLOCK)
    .union(OFlags::CLOEXEC);
const MAX_ENTRIES: usize = 1024;

type Identity = (i128, i128);

fn identity(stat: &Stat) -> Identity {
    (stat.st_dev.into(), stat.st_ino.into())
}

fn changed() -> io::Error {
    io::Error::other("File or folder changed, linked or unavailable")
}

fn excluded() -> io::Error {
    io::Error::other("Path excluded by folder rules")
}

fn snapshot(file: &File, reserve: impl FnOnce(u64) -> io::Result<()>) -> io::Result<String> {
    let before = file.metadata()?;
    reserve(before.len())?;
    let text = read_text(file, SOURCE_LIMIT.min(before.len()))?;
    let after = file.metadata()?;
    if before.len() != text.len() as u64
        || before.len() != after.len()
        || before.modified()? != after.modified()?
    {
        return Err(changed());
    }
    Ok(text)
}

fn kind(stat: &Stat) -> io::Result<bool> {
    match FileType::from_raw_mode(stat.st_mode) {
        FileType::Directory => Ok(true),
        FileType::RegularFile if stat.st_nlink == 1 => Ok(false),
        _ => Err(changed()),
    }
}

pub(super) fn inspect(parent: &File, name: &str) -> io::Result<Entry> {
    if name.is_empty() || matches!(name, "." | "..") || name.contains('/') {
        return Err(changed());
    }
    let stat = fs::statat(parent, name, AtFlags::SYMLINK_NOFOLLOW)?;
    Ok(Entry {
        name: name.into(),
        folder: kind(&stat)?,
        id: identity(&stat),
    })
}

#[derive(Clone, PartialEq, Eq)]
pub(super) struct Entry {
    pub name: String,
    pub folder: bool,
    id: Identity,
}

impl Entry {
    pub fn open(&self, parent: &File) -> io::Result<File> {
        checked_open(parent, self.name.as_ref(), self.id, self.folder)
    }
}

fn checked_open(
    parent: &File,
    name: &std::ffi::OsStr,
    id: Identity,
    folder: bool,
) -> io::Result<File> {
    let stat = fs::statat(parent, name, AtFlags::SYMLINK_NOFOLLOW)?;
    if identity(&stat) != id || kind(&stat)? != folder {
        return Err(changed());
    }
    let flags = if folder {
        FLAGS | OFlags::DIRECTORY
    } else {
        FLAGS
    };
    let file = File::from(fs::openat(parent, name, flags, Mode::empty())?);
    let stat = fs::fstat(&file)?;
    if identity(&stat) != id || kind(&stat)? != folder {
        return Err(changed());
    }
    Ok(file)
}

fn open_root(path: &Path) -> io::Result<File> {
    let flags = FLAGS | OFlags::DIRECTORY;
    let mut dir = fs::open("/", flags, Mode::empty())?;
    let mut parts = path.iter().skip(1);
    #[cfg(target_os = "macos")]
    if matches!(
        parts.clone().next().and_then(|p| p.to_str()),
        Some("var" | "tmp" | "etc")
    ) {
        dir = fs::openat(dir, "private", flags, Mode::empty())?;
    }
    for part in &mut parts {
        dir = fs::openat(dir, part, flags, Mode::empty())?;
    }
    Ok(dir.into())
}

pub(super) struct Root {
    path: PathBuf,
    pinned: File,
}

pub(super) struct Listing {
    pub entries: Vec<Entry>,
    pub truncated: bool,
}

impl Root {
    pub fn new(path: &Path) -> io::Result<Self> {
        let path = std::path::absolute(path)?;
        let pinned = open_root(&path)?;
        Ok(Self { path, pinned })
    }

    pub fn verify(&self) -> io::Result<File> {
        let dir = open_root(&self.path)?;
        if identity(&fs::fstat(&dir)?) != identity(&fs::fstat(&self.pinned)?) {
            return Err(changed());
        }
        Ok(dir)
    }

    fn resolve(&self, trail: &[Entry]) -> io::Result<(File, Rules)> {
        let mut dir = self.verify()?;
        let mut rules = Rules::default();
        rules.load(&dir)?;
        for entry in trail {
            if !entry.folder || !rules.allows(entry) {
                return Err(excluded());
            }
            dir = entry.open(&dir)?;
            rules.descend(&entry.name, &dir)?;
        }
        Ok((dir, rules))
    }

    pub fn list(&self, trail: &[Entry]) -> io::Result<Listing> {
        self.list_while(trail, || true)
    }

    pub fn list_while(
        &self,
        trail: &[Entry],
        mut permit: impl FnMut() -> bool,
    ) -> io::Result<Listing> {
        let (dir, rules) = self.resolve(trail)?;
        let mut entries = Vec::new();
        let mut truncated = false;
        for (i, item) in Dir::read_from(&dir)?.enumerate() {
            if i >= 8192 || !permit() {
                truncated = true;
                break;
            }
            let item = item?;
            let Ok(name) = item.file_name().to_str() else {
                continue;
            };
            if name.starts_with('.') {
                continue;
            }
            if let Ok(entry) = inspect(&dir, name)
                && rules.allows(&entry)
            {
                if entries.len() == MAX_ENTRIES {
                    truncated = true;
                    break;
                }
                entries.push(entry);
            }
        }
        entries.sort_by(|a, b| b.folder.cmp(&a.folder).then(a.name.cmp(&b.name)));
        Ok(Listing { entries, truncated })
    }

    pub fn open_file(&self, trail: &[Entry], entry: &Entry) -> io::Result<File> {
        let (dir, rules) = self.resolve(trail)?;
        if entry.folder || !rules.allows(entry) {
            return Err(excluded());
        }
        entry.open(&dir)
    }

    pub fn read(&self, trail: &[Entry], entry: &Entry) -> io::Result<(File, String)> {
        self.read_with(trail, entry, |_| Ok(()))
    }

    pub fn read_with(
        &self,
        trail: &[Entry],
        entry: &Entry,
        reserve: impl FnOnce(u64) -> io::Result<()>,
    ) -> io::Result<(File, String)> {
        let file = self.open_file(trail, entry)?;
        let text = snapshot(&file, reserve)?;
        let (dir, rules) = self.resolve(trail)?;
        if !rules.allows(entry) || inspect(&dir, &entry.name)? != *entry {
            return Err(changed());
        }
        Ok((file, text))
    }
}

pub(crate) fn reload_direct(path: &Path, original: &File) -> io::Result<String> {
    let path = std::path::absolute(path)?;
    let parent = path.parent().ok_or_else(changed)?;
    let name = path.file_name().ok_or_else(changed)?;
    let expected = identity(&fs::fstat(original)?);
    let verified = || checked_open(&open_root(parent)?, name, expected, false);
    let text = snapshot(&verified()?, |_| Ok(()))?;
    verified()?;
    Ok(text)
}
