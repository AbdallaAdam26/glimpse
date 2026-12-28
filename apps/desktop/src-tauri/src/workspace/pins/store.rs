use super::{Pin, Root, Snapshot, eligible, invalid, shape, validate};
use crate::workspace::store;
use serde::{Deserialize, Serialize};
use std::{
    io::{self, Error},
    path::Path,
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

pub(super) struct Store<'a>(store::Store<'a>);

impl<'a> Store<'a> {
    pub fn new(root: &'a Root, data: &Path) -> io::Result<Self> {
        store::Store::new(root, data, "workspace-pins-v1", LIMIT).map(Self)
    }

    fn read(&self) -> io::Result<(String, Record)> {
        let bytes = self.0.bytes()?;
        let revision = self.0.revision(&bytes);
        if bytes.is_empty() {
            return Ok((
                revision,
                Record {
                    workspace: self.0.name.clone(),
                    generation: 0,
                    pins: vec![],
                },
            ));
        }
        let value: serde_json::Value = serde_json::from_slice(&bytes).map_err(|_| invalid())?;
        shape(&value["pins"])?;
        let record: Record = serde_json::from_slice(&bytes).map_err(|_| invalid())?;
        if record.workspace != self.0.name || record.generation == 0 {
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
        let _lock = self.0.lock("Workspace pin save in progress.")?;
        let (current, mut record) = self.read()?;
        if current != expected {
            return Err(Error::other(CONFLICT));
        }
        record.generation = record.generation.checked_add(1).ok_or_else(invalid)?;
        record.pins = pins;
        let bytes = serde_json::to_vec(&record)?;
        let revision = self.0.replace(&current, &bytes, CONFLICT, || {
            if !record.pins.iter().all(|pin| eligible(self.0.root, pin)) {
                return Err(super::super::denied());
            }
            Ok(())
        })?;
        Ok(Snapshot {
            revision,
            pins: record.pins,
        })
    }
}
