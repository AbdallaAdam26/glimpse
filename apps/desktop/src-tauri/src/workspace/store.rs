use super::{Root, denied};
use crate::storage::{existing, records};
use sha2::{Digest, Sha256};
use std::{
    fs::File,
    io::{self, Error, ErrorKind, Read},
    path::{Path, PathBuf},
};

#[cfg(unix)]
fn identity(file: &File) -> io::Result<(u64, u64)> {
    use std::os::unix::fs::MetadataExt;
    let meta = file.metadata()?;
    Ok((meta.dev(), meta.ino()))
}

#[cfg(windows)]
fn identity(file: &File) -> io::Result<(u64, u64)> {
    let info = winapi_util::file::information(file)?;
    Ok((info.volume_serial_number(), info.file_index()))
}

pub(super) struct Store<'a> {
    pub root: &'a Root,
    limit: u64,
    dir: PathBuf,
    pub name: String,
}

impl<'a> Store<'a> {
    pub fn new(
        root: &'a Root,
        data: &Path,
        namespace: &'static str,
        limit: u64,
    ) -> io::Result<Self> {
        let (device, index) = identity(&root.verified_root()?)?;
        let key = Sha256::new()
            .chain_update(namespace)
            .chain_update([0])
            .chain_update(device.to_le_bytes())
            .chain_update(index.to_le_bytes())
            .chain_update(root.path.as_os_str().as_encoded_bytes())
            .finalize();
        let store = Self {
            root,
            limit,
            dir: data.join(format!(".{namespace}")),
            name: format!("{}.json", hex::encode(key)),
        };
        store.check()?;
        Ok(store)
    }

    fn check(&self) -> io::Result<()> {
        let path = &self.root.path;
        records::check_location(&self.dir, path.to_str().ok_or_else(denied)?, Some(path))?;
        match self.dir.symlink_metadata() {
            Ok(meta) => records::private(&meta),
            Err(err) if err.kind() == ErrorKind::NotFound => Ok(()),
            Err(err) => Err(err),
        }
    }

    pub fn revision(&self, bytes: &[u8]) -> String {
        hex::encode(
            Sha256::new()
                .chain_update(&self.name)
                .chain_update(bytes)
                .finalize(),
        )
    }

    pub fn bytes(&self) -> io::Result<Vec<u8>> {
        let Some(file) = existing(&self.dir, &self.name).map_err(Error::other)? else {
            return Ok(Vec::new());
        };
        records::private(&file.metadata()?)?;
        let mut bytes = Vec::new();
        file.take(self.limit + 1).read_to_end(&mut bytes)?;
        if bytes.len() as u64 > self.limit || !bytes.trim_ascii_start().starts_with(b"{") {
            return Err(Error::other("Invalid workspace record."));
        }
        Ok(bytes)
    }

    pub fn lock(&self, busy: &'static str) -> io::Result<records::RecordLock> {
        let lock = records::lock_record(&self.dir, &self.name, busy)?;
        records::private(&lock.metadata()?)?;
        self.check()?;
        Ok(lock)
    }

    pub fn replace(
        &self,
        expected: &str,
        bytes: &[u8],
        conflict: &'static str,
        verify: impl FnOnce() -> io::Result<()>,
    ) -> io::Result<String> {
        if bytes.len() as u64 > self.limit {
            return Err(Error::other("Workspace record too large."));
        }
        records::replace(&self.dir, &self.name, bytes, || {
            verify()?;
            self.root.verified_root()?;
            self.check()?;
            if self.revision(&self.bytes()?) != expected {
                return Err(Error::other(conflict));
            }
            Ok(())
        })?;
        Ok(self.revision(bytes))
    }
}
