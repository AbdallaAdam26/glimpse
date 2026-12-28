use super::{Workspace, store::Store};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    io::{self, Error},
    path::Path,
};

const CONFLICT: &str = "Workspace reading level changed. Reload it before saving again.";
const LIMIT: u64 = 1024;

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Snapshot {
    revision: String,
    level: Option<u8>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Record {
    workspace: String,
    generation: u64,
    #[serde(deserialize_with = "Option::deserialize")]
    level: Option<u8>,
}

fn invalid() -> Error {
    Error::other("Expected a workspace reading level of 1–4 or null.")
}

fn validate(level: Option<u8>) -> io::Result<Option<u8>> {
    match level {
        None | Some(1..=4) => Ok(level),
        _ => Err(invalid()),
    }
}

fn read(store: &Store<'_>) -> io::Result<(Snapshot, u64)> {
    let bytes = store.bytes()?;
    let revision = store.revision(&bytes);
    if bytes.is_empty() {
        return Ok((
            Snapshot {
                revision,
                level: None,
            },
            0,
        ));
    }
    let record: Record = serde_json::from_slice(&bytes).map_err(|_| invalid())?;
    if record.workspace != store.name || record.generation == 0 {
        return Err(invalid());
    }
    let level = validate(record.level)?;
    Ok((Snapshot { revision, level }, record.generation))
}

pub(super) fn access(
    workspace: &Workspace,
    id: &str,
    data: &Path,
    update: Option<(String, Value)>,
) -> io::Result<Snapshot> {
    let root = workspace.current(id)?;
    let store = Store::new(root, data, "workspace-level-v1", LIMIT)?;
    let Some((expected, value)) = update else {
        let (snapshot, _) = read(&store)?;
        root.verified_root()?;
        return Ok(snapshot);
    };
    let level = validate(serde_json::from_value(value).map_err(|_| invalid())?)?;
    let _lock = store.lock("Workspace reading level save in progress.")?;
    let (current, generation) = read(&store)?;
    if current.revision != expected {
        return Err(Error::other(CONFLICT));
    }
    let bytes = serde_json::to_vec(&Record {
        workspace: store.name.clone(),
        generation: generation.checked_add(1).ok_or_else(invalid)?,
        level,
    })?;
    let revision = store.replace(&expected, &bytes, CONFLICT, || Ok(()))?;
    Ok(Snapshot { revision, level })
}

#[cfg(test)]
mod tests;
