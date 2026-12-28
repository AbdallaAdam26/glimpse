pub mod local;

use std::{
    collections::VecDeque,
    io::{self, Error},
    time::{SystemTime, UNIX_EPOCH},
};

const MAX_VERSIONS: usize = 20;
const MAX_BYTES: usize = 32 * 1024 * 1024;

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    pub id: String,
    pub saved_at: u64,
    pub size: usize,
}

struct Snapshot {
    version: Version,
    text: String,
}

#[derive(Default)]
pub struct History {
    snapshots: VecDeque<Snapshot>,
    next_id: u64,
}

impl History {
    pub fn record(&mut self, text: String) {
        self.next_id += 1;
        let version = Version {
            id: self.next_id.to_string(),
            saved_at: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64,
            size: text.len(),
        };
        self.snapshots.push_front(Snapshot { version, text });
        self.trim(MAX_BYTES);
    }

    fn trim(&mut self, budget: usize) {
        let mut bytes = 0;
        let keep = self
            .snapshots
            .iter()
            .take(MAX_VERSIONS)
            .take_while(|snapshot| {
                bytes += snapshot.version.size;
                bytes <= budget
            })
            .count();
        self.snapshots.truncate(keep);
    }

    pub fn list(&self) -> Vec<Version> {
        self.snapshots.iter().map(|s| s.version.clone()).collect()
    }

    pub fn read(&self, id: &str) -> io::Result<String> {
        self.snapshots
            .iter()
            .find(|s| s.version.id == id)
            .map(|s| s.text.clone())
            .ok_or_else(|| Error::other("History version unavailable."))
    }

    pub fn clear(&mut self) {
        self.snapshots.clear();
    }
}

#[cfg(test)]
mod tests;
