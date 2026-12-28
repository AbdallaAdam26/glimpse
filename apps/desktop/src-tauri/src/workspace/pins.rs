mod store;

use super::{Root, Workspace, policy};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    io::{self, Error},
    path::Path,
};

const MAX_SAFE: u64 = (1 << 53) - 1;

#[derive(Debug, Serialize)]
pub struct Snapshot {
    revision: String,
    pins: Vec<Pin>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Pin {
    path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    position: Option<Position>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Position {
    line: u64,
    column: u64,
    level: u8,
}

fn invalid() -> Error {
    Error::other("Invalid workspace pins.")
}

fn shape(value: &Value) -> io::Result<()> {
    let array = value.as_array().ok_or_else(invalid)?;
    if array.len() > 12
        || array
            .iter()
            .any(|pin| !pin.is_object() || pin.get("position").is_some_and(|p| !p.is_object()))
    {
        return Err(invalid());
    }
    Ok(())
}

fn validate(pins: &[Pin]) -> io::Result<()> {
    for (index, pin) in pins.iter().enumerate() {
        policy::validate(&pin.path)?;
        if pins[..index].iter().any(|p| p.path == pin.path)
            || pin.position.as_ref().is_some_and(|p| {
                !(1..=MAX_SAFE).contains(&p.line)
                    || !(1..=MAX_SAFE).contains(&p.column)
                    || !(1..=4).contains(&p.level)
            })
        {
            return Err(invalid());
        }
    }
    Ok(())
}

fn eligible(root: &Root, pin: &Pin) -> bool {
    root.verified_file(&pin.path)
        .and_then(|(_, file)| file.as_file().metadata())
        .is_ok_and(|meta| meta.len() <= glimpse_core::SOURCE_LIMIT)
}

fn filter(root: &Root, pins: &mut Vec<Pin>) -> io::Result<()> {
    if !pins.is_empty() {
        root.resolve("")?;
        pins.retain(|p| eligible(root, p));
    }
    root.verified_root()?;
    Ok(())
}

pub(super) fn access(
    workspace: &Workspace,
    id: &str,
    data: &Path,
    update: Option<(String, Value)>,
) -> io::Result<Snapshot> {
    let root = workspace.current(id)?;
    let store = store::Store::new(root, data)?;
    if let Some((revision, value)) = update {
        shape(&value)?;
        let mut pins: Vec<Pin> = serde_json::from_value(value).map_err(|_| invalid())?;
        validate(&pins)?;
        filter(root, &mut pins)?;
        store.save(&revision, pins)
    } else {
        let mut snapshot = store.load()?;
        filter(root, &mut snapshot.pins)?;
        Ok(snapshot)
    }
}

#[cfg(test)]
mod tests;
