//! Folders whose programs the reader agreed to run.

use crate::storage;
use serde::{Deserialize, Serialize};
use std::{
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

const FILE: &str = "trusted.json";
const LIMIT: usize = 200;

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Saved {
    folders: Vec<Folder>,
}

/// Another folder put at the same path was never agreed to, so the path alone isn't enough.
#[derive(Serialize, Deserialize, PartialEq)]
struct Folder {
    path: PathBuf,
    made: u128,
    number: u64,
}

impl Folder {
    fn at(path: &Path) -> Option<Self> {
        let meta = path.symlink_metadata().ok().filter(|meta| meta.is_dir())?;
        #[cfg(unix)]
        let number = std::os::unix::fs::MetadataExt::ino(&meta);
        #[cfg(windows)]
        let number = 0;
        // Some systems don't keep when a folder was made.
        let made = meta
            .created()
            .ok()
            .and_then(|made| made.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |made| made.as_nanos());
        Some(Self {
            path: path.to_owned(),
            made,
            number,
        })
    }
}

pub fn has(dir: &Path, folder: &Path) -> bool {
    let Some(folder) = Folder::at(folder) else {
        return false;
    };
    storage::load::<Saved>(dir, FILE).is_ok_and(|saved| saved.folders.contains(&folder))
}

pub fn set(dir: &Path, folder: &Path, allow: bool) -> Result<(), &'static str> {
    let mut saved = storage::load::<Saved>(dir, FILE)?;
    saved.folders.retain(|known| known.path != folder);
    if allow {
        let folder = Folder::at(folder).ok_or("The folder is no longer there.")?;
        saved.folders.insert(0, folder);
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
        std::fs::create_dir_all(folder.join("inside")).unwrap();
        assert!(!has(&config, &folder));
        set(&config, &folder, true).unwrap();
        assert!(has(&config, &folder));
        assert!(!has(&config, &folder.join("inside")));
        assert!(!has(&config, &root));
        set(&config, &folder, false).unwrap();
        assert!(!has(&config, &folder));
    }

    #[test]
    fn another_folder_at_the_same_path_is_not_trusted() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().canonicalize().unwrap();
        let (config, folder) = (root.join("config"), root.join("app"));
        std::fs::create_dir(&folder).unwrap();
        set(&config, &folder, true).unwrap();
        std::fs::rename(&folder, root.join("moved")).unwrap();
        assert!(!has(&config, &folder));
        std::fs::create_dir(&folder).unwrap();
        assert!(!has(&config, &folder));
    }
}
