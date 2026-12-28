use super::{
    Listing,
    model::{MAX_BYTES, Record, invalid},
};
use crate::{
    files::{Session, disk},
    storage::{existing, records},
};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{self, Error, ErrorKind, Read},
    path::{Path, PathBuf},
};

const RECORD_LIMIT: u64 = (MAX_BYTES * 6 + 2048) as u64;
const CONFLICT: &str = "Local revisions changed. Reload the list before trying again.";

fn private(_meta: &fs::Metadata) -> io::Result<()> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if _meta.uid() != rustix::process::geteuid().as_raw() || _meta.mode() & 0o077 != 0 {
            return Err(Error::other("Local revision storage must be private."));
        }
    }
    Ok(())
}

pub(super) struct Store<'a> {
    session: &'a Session,
    path: &'a str,
    workspace: Option<&'a Path>,
    dir: PathBuf,
    name: String,
}

impl<'a> Store<'a> {
    pub fn new(
        session: &'a Session,
        path: &'a str,
        data: &Path,
        workspace: Option<&'a Path>,
    ) -> Self {
        let hash = Sha256::new()
            .chain_update(b"local-revisions-v1\0")
            .chain_update(path)
            .finalize();
        Self {
            session,
            path,
            workspace,
            dir: data.join(".local-revisions-v1"),
            name: format!("{}.json", hex::encode(hash)),
        }
    }

    fn verify(&self) -> io::Result<()> {
        let active = self.session.active_identity(self.path)?;
        if &disk::current(Path::new(self.path))? != active {
            return Err(Error::other("The active file changed. Reopen it first."));
        }
        records::check_location(&self.dir, self.path, self.workspace)?;
        match self.dir.symlink_metadata() {
            Ok(meta) => private(&meta),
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
        private(&file.metadata()?)?;
        let mut bytes = Vec::new();
        file.take(RECORD_LIMIT + 1).read_to_end(&mut bytes)?;
        if bytes.len() as u64 > RECORD_LIMIT || !bytes.trim_ascii_start().starts_with(b"{") {
            return Err(invalid());
        }
        Ok(bytes)
    }

    fn load(&self, expected: Option<&str>) -> io::Result<(String, Record)> {
        self.verify()?;
        let bytes = self.bytes()?;
        let revision = self.revision(&bytes);
        if expected.is_some_and(|r| r != revision) {
            return Err(Error::other(CONFLICT));
        }
        let record = if bytes.is_empty() {
            Record::empty(&self.name)
        } else {
            let record: Record = serde_json::from_slice(&bytes).map_err(|_| invalid())?;
            record.validate(&self.name)?;
            record
        };
        self.verify()?;
        Ok((revision, record))
    }

    pub fn list(&self) -> io::Result<Listing> {
        let (revision, record) = self.load(None)?;
        Ok(record.listing(revision))
    }

    pub fn read(&self, expected: &str, id: &str) -> io::Result<String> {
        self.load(Some(expected))?.1.take(id)
    }

    pub fn save(&self, expected: &str, text: String) -> io::Result<Listing> {
        self.update(expected, |record| record.add(text))
    }

    pub fn delete(&self, expected: &str, id: &str) -> io::Result<Listing> {
        self.update(expected, |record| record.take(id).map(drop))
    }

    fn update(
        &self,
        expected: &str,
        change: impl FnOnce(&mut Record) -> io::Result<()>,
    ) -> io::Result<Listing> {
        self.verify()?;
        let lock =
            records::lock_record(&self.dir, &self.name, "Local revision update in progress.")?;
        private(&lock.metadata()?)?;
        let result = self.commit(expected, change);
        let _ = lock.unlock();
        result
    }

    fn commit(
        &self,
        expected: &str,
        change: impl FnOnce(&mut Record) -> io::Result<()>,
    ) -> io::Result<Listing> {
        let (_, mut record) = self.load(Some(expected))?;
        record.advance()?;
        change(&mut record)?;
        let bytes = serde_json::to_vec(&record)?;
        records::replace(&self.dir, &self.name, &bytes, || {
            self.verify()?;
            if self.revision(&self.bytes()?) != expected {
                return Err(Error::other(CONFLICT));
            }
            Ok(())
        })?;
        Ok(record.listing(self.revision(&bytes)))
    }
}
