use super::{super::Version, Listing};
use glimpse_core::check_text;
use serde::{Deserialize, Serialize};
use std::{
    io::{self, Error},
    time::{SystemTime, UNIX_EPOCH},
};

const MAX_COUNT: usize = 10;
pub(super) const MAX_BYTES: usize = 2 * 1024 * 1024;
const MAX_TIMESTAMP: u64 = (1 << 53) - 1;

pub(super) fn invalid() -> Error {
    Error::other("Invalid local revision record.")
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Entry {
    id: u64,
    saved_at: u64,
    text: String,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Record {
    file: String,
    generation: u64,
    entries: Vec<Entry>,
}

impl Record {
    pub fn empty(name: &str) -> Self {
        Self {
            file: name.into(),
            generation: 0,
            entries: Vec::new(),
        }
    }

    fn size(&self) -> usize {
        self.entries.iter().map(|entry| entry.text.len()).sum()
    }

    pub fn validate(&self, name: &str) -> io::Result<()> {
        if self.file != name
            || self.generation == 0
            || self.entries.len() > MAX_COUNT
            || self.size() > MAX_BYTES
        {
            return Err(invalid());
        }
        let mut upper = self.generation;
        for entry in &self.entries {
            if !(1..=upper).contains(&entry.id) || !(1..=MAX_TIMESTAMP).contains(&entry.saved_at) {
                return Err(invalid());
            }
            check_text(&entry.text, MAX_BYTES as u64)?;
            upper = entry.id - 1;
        }
        Ok(())
    }

    pub fn listing(self, revision: String) -> Listing {
        Listing {
            revision,
            entries: self
                .entries
                .into_iter()
                .map(|entry| Version {
                    id: entry.id.to_string(),
                    saved_at: entry.saved_at,
                    size: entry.text.len(),
                })
                .collect(),
        }
    }

    pub fn advance(&mut self) -> io::Result<()> {
        self.generation = self.generation.checked_add(1).ok_or_else(invalid)?;
        Ok(())
    }

    pub fn add(&mut self, text: String) -> io::Result<()> {
        if self.entries.len() >= MAX_COUNT {
            return Err(Error::other(
                "10 local revisions saved. Delete a revision before saving another.",
            ));
        }
        if text.len() > MAX_BYTES - self.size() {
            return Err(Error::other(
                "Local revisions exceed 2 MiB combined. Reduce the text or delete a revision first.",
            ));
        }
        check_text(&text, MAX_BYTES as u64)?;
        let saved_at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(Error::other)?
            .as_millis();
        if !(1..=u128::from(MAX_TIMESTAMP)).contains(&saved_at) {
            return Err(Error::other("Invalid local revision timestamp."));
        }
        self.entries.insert(
            0,
            Entry {
                id: self.generation,
                saved_at: saved_at as u64,
                text,
            },
        );
        Ok(())
    }

    pub fn take(&mut self, id: &str) -> io::Result<String> {
        let index = self
            .entries
            .iter()
            .position(|entry| entry.id.to_string() == id)
            .ok_or_else(|| Error::other("Local revision unavailable. Reload the list."))?;
        Ok(self.entries.remove(index).text)
    }
}
