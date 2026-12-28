use super::{Pin, Root, Snapshot, eligible, invalid, shape, validate};
use crate::storage::{existing, records};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs::File,
    io::{self, Error, ErrorKind, Read},
    path::{Path, PathBuf},
};

const LIMIT: u64 = 128 * 1024;
const CONFLICT: &str = "Saved pins changed. Reload them before saving again.";

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Record {
    workspace: String,
    generation: u64,
    pins: Vec<Pin>,
}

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
    root: &'a Root,
    dir: PathBuf,
    name: String,
}

impl<'a> Store<'a> {
    pub fn new(root: &'a Root, data: &Path) -> io::Result<Self> {
        let (device, index) = identity(&root.verified_root()?)?;
        let key = Sha256::new()
            .chain_update(b"workspace-pins-v1\0")
            .chain_update(device.to_le_bytes())
            .chain_update(index.to_le_bytes())
            .chain_update(root.path.as_os_str().as_encoded_bytes())
            .finalize();
        let store = Self {
            root,
            dir: data.join(".workspace-pins-v1"),
            name: format!("{}.json", hex::encode(key)),
        };
        store.check()?;
        Ok(store)
    }

    fn check(&self) -> io::Result<()> {
        let path = &self.root.path;
        records::check_location(&self.dir, path.to_str().ok_or_else(invalid)?, Some(path))?;
        match self.dir.symlink_metadata() {
            Ok(meta) => records::private(&meta),
            Err(err) if err.kind() == ErrorKind::NotFound => Ok(()),
            Err(err) => Err(err),
        }
    }

    fn revision(&self, bytes: &[u8]) -> String {
        hex::encode(
            Sha256::new()
                .chain_update(&self.name)
                .chain_update(bytes)
                .finalize(),
        )
    }

    fn bytes(&self) -> io::Result<Vec<u8>> {
        let Some(file) = existing(&self.dir, &self.name).map_err(Error::other)? else {
            return Ok(Vec::new());
        };
        records::private(&file.metadata()?)?;
        let mut bytes = Vec::new();
        file.take(LIMIT + 1).read_to_end(&mut bytes)?;
        if bytes.len() as u64 > LIMIT || !bytes.trim_ascii_start().starts_with(b"{") {
            return Err(invalid());
        }
        Ok(bytes)
    }

    fn read(&self) -> io::Result<(String, Record)> {
        let bytes = self.bytes()?;
        let revision = self.revision(&bytes);
        if bytes.is_empty() {
            return Ok((
                revision,
                Record {
                    workspace: self.name.clone(),
                    generation: 0,
                    pins: vec![],
                },
            ));
        }
        let value: serde_json::Value = serde_json::from_slice(&bytes).map_err(|_| invalid())?;
        shape(&value["pins"])?;
        let record: Record = serde_json::from_slice(&bytes).map_err(|_| invalid())?;
        if record.workspace != self.name || record.generation == 0 {
            return Err(invalid());
        }
        validate(&record.pins)?;
        Ok((revision, record))
    }

    pub fn load(&self) -> io::Result<Snapshot> {
        let (revision, record) = self.read()?;
        Ok(Snapshot {
            revision,
            pins: record.pins,
        })
    }

    pub fn save(&self, expected: &str, pins: Vec<Pin>) -> io::Result<Snapshot> {
        let lock = records::lock_record(&self.dir, &self.name, "Workspace pin save in progress.")?;
        let result = self.commit(&lock, expected, pins);
        let _ = lock.unlock();
        result
    }

    fn commit(&self, lock: &File, expected: &str, pins: Vec<Pin>) -> io::Result<Snapshot> {
        records::private(&lock.metadata()?)?;
        self.check()?;
        let (current, mut record) = self.read()?;
        if current != expected {
            return Err(Error::other(CONFLICT));
        }
        record.generation = record.generation.checked_add(1).ok_or_else(invalid)?;
        record.pins = pins;
        let bytes = serde_json::to_vec(&record)?;
        if bytes.len() as u64 > LIMIT {
            return Err(invalid());
        }
        records::replace(&self.dir, &self.name, &bytes, || {
            if !record.pins.iter().all(|pin| eligible(self.root, pin)) {
                return Err(super::super::denied());
            }
            self.root.verified_root()?;
            self.check()?;
            if self.revision(&self.bytes()?) != current {
                return Err(Error::other(CONFLICT));
            }
            Ok(())
        })?;
        Ok(Snapshot {
            revision: self.revision(&bytes),
            pins: record.pins,
        })
    }
}
