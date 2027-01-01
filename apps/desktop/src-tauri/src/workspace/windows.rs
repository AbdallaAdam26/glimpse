use super::denied;
use std::{
    fs::{self, File, OpenOptions},
    io,
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::Path,
};

const REPARSE_POINT: u32 = 0x400;
const OPEN_REPARSE_POINT: u32 = 0x00200000;
const BACKUP_SEMANTICS: u32 = 0x02000000;

fn checked(path: &Path, dir: bool) -> io::Result<File> {
    let file = OpenOptions::new()
        .read(true)
        .share_mode(if dir { 3 } else { 7 })
        .custom_flags(OPEN_REPARSE_POINT | BACKUP_SEMANTICS)
        .open(path)?;
    let meta = file.metadata()?;
    if meta.file_attributes() & REPARSE_POINT != 0
        || meta.is_dir() != dir
        || (!dir
            && (!meta.is_file() || winapi_util::file::information(&file)?.number_of_links() != 1))
        || fs::canonicalize(path)? != path
    {
        return Err(denied());
    }
    Ok(file)
}

pub fn root(path: &Path) -> io::Result<File> {
    checked(path, true)
}

pub fn names(_: &File, path: &Path) -> io::Result<impl Iterator<Item = io::Result<String>>> {
    Ok(fs::read_dir(path)?.map(|entry| Ok(entry?.file_name().into_string().unwrap_or_default())))
}

pub fn directory(_: &File, path: &Path, name: &str) -> io::Result<bool> {
    let child = path.join(name);
    let dir = child.symlink_metadata()?.is_dir();
    checked(&child, dir)?;
    Ok(dir)
}

pub fn child(_: &File, path: &Path, name: &str, dir: bool) -> io::Result<File> {
    checked(&path.join(name), dir)
}

pub fn create(_: &File, path: &Path, name: &str, dir: bool) -> io::Result<()> {
    let path = path.join(name);
    if dir {
        return fs::create_dir(path);
    }
    OpenOptions::new().write(true).create_new(true).open(path)?;
    Ok(())
}

pub fn rename(_: &File, path: &Path, from: &str, to: &str) -> io::Result<()> {
    let (from, to, same) = (
        path.join(from),
        path.join(to),
        from.to_lowercase() == to.to_lowercase(),
    );
    if !same && to.symlink_metadata().is_ok() {
        return Err(io::ErrorKind::AlreadyExists.into());
    }
    fs::rename(from, to)
}
