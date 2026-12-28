use super::{
    Snapshot,
    model::{self, Note, invalid},
};
use crate::storage::{check_directory, existing};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{self, Error, ErrorKind, Read, Write},
    path::{Path, PathBuf},
};
use tempfile::NamedTempFile;

const LIMIT: u64 = 6 * 1024 * 1024;
const CONFLICT: &str = "Notes changed. Reload notes and try again.";
const UNAVAILABLE: &str = "Notes storage unavailable.";

#[derive(Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Record {
    file: String,
    generation: u64,
    notes: Vec<Note>,
}

pub(super) struct Store {
    dir: PathBuf,
    name: String,
}

impl Store {
    pub(super) fn new(data: &Path, path: &str, workspace: Option<&Path>) -> io::Result<Self> {
        let dir = data.join(".notes-v1");
        check_directory(&dir).map_err(Error::other)?;
        let parent = dir
            .ancestors()
            .find(|p| p.exists())
            .ok_or_else(|| Error::other(UNAVAILABLE))?;
        let physical = parent
            .canonicalize()?
            .join(dir.strip_prefix(parent).unwrap());
        if Path::new(path).starts_with(&physical)
            || workspace
                .is_some_and(|root| physical.starts_with(root) || root.starts_with(&physical))
        {
            return Err(Error::other("Notes storage must be outside the workspace."));
        }
        let name = format!("{}.json", hex::encode(Sha256::digest(path.as_bytes())));
        Ok(Self { dir, name })
    }

    fn revision(&self, bytes: &[u8]) -> String {
        let hash = Sha256::new()
            .chain_update(&self.name)
            .chain_update(bytes)
            .finalize();
        hex::encode(hash)
    }

    fn bytes(&self) -> io::Result<Vec<u8>> {
        let Some(file) = existing(&self.dir, &self.name).map_err(Error::other)? else {
            return Ok(Vec::new());
        };
        let mut bytes = Vec::new();
        file.take(LIMIT + 1).read_to_end(&mut bytes)?;
        if bytes.len() as u64 > LIMIT || !bytes.trim_ascii_start().starts_with(b"{") {
            return Err(invalid());
        }
        Ok(bytes)
    }

    fn read(&self) -> io::Result<(String, Record)> {
        let bytes = self.bytes()?;
        if bytes.is_empty() {
            return Ok((self.revision(&[]), Record::default()));
        }
        let record: Record = serde_json::from_slice(&bytes).map_err(|_| invalid())?;
        if record.file != self.name || record.generation == 0 {
            return Err(invalid());
        }
        model::validate(&record.notes)?;
        let json: serde_json::Value = serde_json::from_slice(&bytes).map_err(|_| invalid())?;
        model::shape(&json["notes"])?;
        Ok((self.revision(&bytes), record))
    }

    pub(super) fn load(&self) -> io::Result<Snapshot> {
        let (revision, record) = self.read()?;
        Ok(Snapshot {
            revision,
            notes: record.notes,
        })
    }

    pub(super) fn check_revision(&self, expected: &str) -> io::Result<()> {
        if self.revision(&self.bytes()?) != expected {
            return Err(Error::other(CONFLICT));
        }
        Ok(())
    }

    pub(super) fn lock(&self) -> io::Result<File> {
        check_directory(&self.dir).map_err(Error::other)?;
        let mut builder = fs::DirBuilder::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            builder.mode(0o700);
        }
        builder.recursive(true).create(&self.dir)?;
        check_directory(&self.dir).map_err(Error::other)?;
        let lock = match File::create_new(self.dir.join(".lock")) {
            Ok(file) => file,
            Err(e) if e.kind() == ErrorKind::AlreadyExists => existing(&self.dir, ".lock")
                .map_err(Error::other)?
                .ok_or_else(|| Error::other(UNAVAILABLE))?,
            Err(e) => return Err(e),
        };
        lock.try_lock()
            .map_err(|_| Error::other("Notes save in progress."))?;
        Ok(lock)
    }

    pub(super) fn save(
        &self,
        revision: &str,
        notes: Vec<Note>,
        verify: impl FnOnce() -> io::Result<()>,
    ) -> io::Result<Snapshot> {
        let _lock = self.lock()?;
        let (current, previous) = self.read()?;
        if revision != current {
            return Err(Error::other(CONFLICT));
        }
        let record = Record {
            file: self.name.clone(),
            generation: previous.generation.checked_add(1).ok_or_else(invalid)?,
            notes,
        };
        let bytes = serde_json::to_vec(&record)?;
        if bytes.len() as u64 > LIMIT {
            return Err(invalid());
        }
        let mut staged = NamedTempFile::new_in(&self.dir)?;
        staged.write_all(&bytes)?;
        staged.as_file().sync_all()?;
        verify()?;
        self.check_revision(&current)?;
        staged
            .persist(self.dir.join(&self.name))
            .map_err(|_| Error::other(UNAVAILABLE))?;
        Ok(Snapshot {
            revision: self.revision(&bytes),
            notes: record.notes,
        })
    }
}
