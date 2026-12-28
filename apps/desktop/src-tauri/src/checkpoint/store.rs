use super::{Kind, Snapshot};
use crate::storage::{existing, records};
use glimpse_core::check_text;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{self, Error, ErrorKind, Read},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

const LIMIT: u64 = 2 * 1024 * 1024;
const RECORD_LIMIT: u64 = LIMIT * 6 + 512;
const MAX_TIMESTAMP: u64 = (1 << 53) - 1;
const CONFLICT: &str = "Local draft changed. Reload and review it before trying again.";

fn invalid() -> Error {
    Error::other("Invalid local draft record.")
}

fn private(_metadata: &fs::Metadata) -> io::Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if _metadata.uid() != rustix::process::geteuid().as_raw() || _metadata.mode() & 0o077 != 0 {
            return Err(Error::other("Local draft storage must be private."));
        }
    }
    Ok(())
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Record {
    file: String,
    generation: u64,
    saved_at: u64,
    text: String,
}

impl Record {
    fn snapshot(self, revision: String) -> Snapshot {
        let present = self.saved_at != 0;
        Snapshot {
            revision,
            text: present.then_some(self.text),
            saved_at: present.then_some(self.saved_at),
        }
    }
}

pub(super) struct Store {
    kind: Kind,
    dir: PathBuf,
    name: String,
}

impl Store {
    pub fn new(kind: Kind, data: &Path, path: &str, workspace: Option<&Path>) -> io::Result<Self> {
        let dir = data.join(match kind {
            Kind::Checkpoint => ".checkpoints-v1",
            Kind::Recovery => ".recovery-v1",
        });
        records::check_location(&dir, path, workspace)?;
        match dir.symlink_metadata() {
            Ok(meta) => private(&meta)?,
            Err(err) if err.kind() == ErrorKind::NotFound => (),
            Err(err) => return Err(err),
        }
        let mut hash = Sha256::new();
        if matches!(kind, Kind::Recovery) {
            hash.update(b"recovery-v1\0");
        }
        hash.update(path.as_bytes());
        let name = format!("{}.json", hex::encode(hash.finalize()));
        Ok(Self { kind, dir, name })
    }

    fn revision(&self, bytes: &[u8]) -> String {
        hex::encode(
            Sha256::new()
                .chain_update(match self.kind {
                    Kind::Checkpoint => "checkpoint-v1",
                    Kind::Recovery => "recovery-v1",
                })
                .chain_update(&self.name)
                .chain_update(bytes)
                .finalize(),
        )
    }

    fn bytes(&self) -> io::Result<Vec<u8>> {
        let Some(file) = existing(&self.dir, &self.name).map_err(Error::other)? else {
            return Ok(Vec::new());
        };
        private(&file.metadata()?)?;
        let mut bytes = Vec::new();
        file.take(RECORD_LIMIT + 1).read_to_end(&mut bytes)?;
        if bytes.len() as u64 > RECORD_LIMIT || !bytes.trim_ascii_start().starts_with(b"{") {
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
                    file: self.name.clone(),
                    generation: 0,
                    saved_at: 0,
                    text: String::new(),
                },
            ));
        }
        let record: Record = serde_json::from_slice(&bytes).map_err(|_| invalid())?;
        if record.file != self.name
            || record.generation == 0
            || (record.saved_at == 0 && !record.text.is_empty())
            || record.saved_at > MAX_TIMESTAMP
        {
            return Err(invalid());
        }
        check_text(&record.text, LIMIT)?;
        Ok((revision, record))
    }

    pub fn load(&self) -> io::Result<Snapshot> {
        let (revision, record) = self.read()?;
        Ok(record.snapshot(revision))
    }

    pub fn update(
        &self,
        expected: &str,
        text: Option<String>,
        verify: impl FnOnce() -> io::Result<()>,
    ) -> io::Result<Snapshot> {
        if let Some(text) = &text {
            check_text(text, LIMIT)?;
        }
        let lock = match self.kind {
            Kind::Checkpoint => records::lock(&self.dir, "Checkpoint update in progress."),
            Kind::Recovery => {
                records::lock_record(&self.dir, &self.name, "Recovery update in progress.")
            }
        }?;
        private(&self.dir.symlink_metadata()?)?;
        private(&lock.metadata()?)?;
        let (revision, mut record) = self.read()?;
        if expected != revision {
            return Err(Error::other(CONFLICT));
        }
        record.generation = record.generation.checked_add(1).ok_or_else(invalid)?;
        record.saved_at = if text.is_some() {
            let millis = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_err(Error::other)?
                .as_millis();
            if !(1..=u128::from(MAX_TIMESTAMP)).contains(&millis) {
                return Err(Error::other("Invalid local draft timestamp."));
            }
            millis as u64
        } else {
            0
        };
        record.text = text.unwrap_or_default();
        let bytes = serde_json::to_vec(&record)?;
        records::replace(&self.dir, &self.name, &bytes, || {
            verify()?;
            private(&self.dir.symlink_metadata()?)?;
            if self.revision(&self.bytes()?) != revision {
                return Err(Error::other(CONFLICT));
            }
            Ok(())
        })?;
        Ok(record.snapshot(self.revision(&bytes)))
    }
}
