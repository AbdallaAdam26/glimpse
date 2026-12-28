use super::denied;
use rustix::fs::{AtFlags, Dir, FileType, Mode, OFlags, openat, statat};
use std::{fs::File, io, os::unix::fs::MetadataExt, path::Path};

const FLAGS: OFlags = OFlags::RDONLY
    .union(OFlags::NOFOLLOW)
    .union(OFlags::CLOEXEC)
    .union(OFlags::NONBLOCK);

pub fn root(path: &Path) -> io::Result<File> {
    Ok(rustix::fs::open(path, FLAGS | OFlags::DIRECTORY, Mode::empty())?.into())
}

pub fn names(parent: &File, _: &Path) -> io::Result<impl Iterator<Item = io::Result<String>>> {
    Ok(Dir::read_from(parent)?.filter_map(|item| match item {
        Err(err) => Some(Err(err.into())),
        Ok(entry) => match entry.file_name().to_str() {
            Ok("." | "..") => None,
            Ok(name) => Some(Ok(name.to_owned())),
            Err(_) => Some(Ok(String::new())),
        },
    }))
}

pub fn directory(parent: &File, _: &Path, name: &str) -> io::Result<bool> {
    let stat = statat(parent, name, AtFlags::SYMLINK_NOFOLLOW)?;
    match FileType::from_raw_mode(stat.st_mode) {
        FileType::Directory => Ok(true),
        FileType::RegularFile if stat.st_nlink == 1 => Ok(false),
        _ => Err(denied()),
    }
}

pub fn child(parent: &File, path: &Path, name: &str, dir: bool) -> io::Result<File> {
    if directory(parent, path, name)? != dir {
        return Err(denied());
    }
    let flags = if dir {
        FLAGS | OFlags::DIRECTORY
    } else {
        FLAGS
    };
    let file = File::from(openat(parent, name, flags, Mode::empty())?);
    let meta = file.metadata()?;
    if !dir && (!meta.is_file() || meta.nlink() != 1) {
        return Err(denied());
    }
    Ok(file)
}
