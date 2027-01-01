//! Folders whose programs the reader agreed to run.

use crate::storage;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

const FILE: &str = "trusted.json";
const LIMIT: usize = 200;

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Saved {
    folders: Vec<PathBuf>,
}

pub fn has(dir: &Path, folder: &Path) -> bool {
    storage::load::<Saved>(dir, FILE).is_ok_and(|saved| saved.folders.iter().any(|f| f == folder))
}

pub fn set(dir: &Path, folder: &Path, allow: bool) -> Result<(), &'static str> {
    let mut saved = storage::load::<Saved>(dir, FILE)?;
    saved.folders.retain(|known| known != folder);
    if allow {
        saved.folders.insert(0, folder.to_owned());
        saved.folders.truncate(LIMIT);
    }
    storage::save(dir, FILE, &saved)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trust_covers_one_folder_and_can_be_taken_back() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().canonicalize().unwrap();
        let (config, folder) = (root.join("config"), root.join("app"));
        assert!(!has(&config, &folder));
        set(&config, &folder, true).unwrap();
        assert!(has(&config, &folder));
        assert!(!has(&config, &folder.join("inside")));
        assert!(!has(&config, &root));
        set(&config, &folder, false).unwrap();
        assert!(!has(&config, &folder));
    }
}
