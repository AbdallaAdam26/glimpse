//! Folders the reader opened before, newest first, so Home can offer them again.
use crate::storage;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};

const FILE: &str = "recent.json";
const LIMIT: usize = 6;

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Saved {
    folders: Vec<PathBuf>,
}

#[derive(Serialize)]
pub struct Recent {
    key: String,
    name: String,
    location: String,
}

fn key(path: &Path) -> String {
    hex::encode(Sha256::digest(path.as_os_str().as_encoded_bytes()))
}

fn load(dir: &Path) -> Vec<PathBuf> {
    storage::load::<Saved>(dir, FILE)
        .map(|saved| saved.folders)
        .unwrap_or_default()
}

pub fn add(dir: &Path, path: &Path) -> Result<(), &'static str> {
    let mut folders = load(dir);
    folders.retain(|folder| folder != path);
    folders.insert(0, path.to_owned());
    folders.truncate(LIMIT);
    storage::save(dir, FILE, &Saved { folders })
}

pub fn find(dir: &Path, wanted: &str) -> Option<PathBuf> {
    load(dir).into_iter().find(|path| key(path) == wanted)
}

pub fn list(dir: &Path, home: Option<&Path>) -> Vec<Recent> {
    load(dir)
        .into_iter()
        .filter(|path| path.is_dir())
        .filter_map(|path| {
            let parent = path.parent()?;
            let location = match home.and_then(|home| parent.strip_prefix(home).ok()) {
                Some(rest) if rest.as_os_str().is_empty() => "~".into(),
                Some(rest) => format!("~/{}", rest.display()),
                None => parent.display().to_string(),
            };
            Some(Recent {
                key: key(&path),
                name: path.file_name()?.to_str()?.to_owned(),
                location,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn folders_are_newest_first_unique_and_limited() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().canonicalize().unwrap();
        let config = root.join("config");
        for index in 0..8 {
            let folder = root.join(format!("project-{index}"));
            fs::create_dir(&folder).unwrap();
            add(&config, &folder).unwrap();
        }
        add(&config, &root.join("project-5")).unwrap();
        let names: Vec<_> = list(&config, None).into_iter().map(|r| r.name).collect();
        assert_eq!(
            names,
            [
                "project-5",
                "project-7",
                "project-6",
                "project-4",
                "project-3",
                "project-2"
            ]
        );
    }

    #[test]
    fn missing_folders_are_hidden_and_unknown_keys_open_nothing() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().canonicalize().unwrap();
        let (config, folder) = (root.join("config"), root.join("code").join("app"));
        fs::create_dir_all(&folder).unwrap();
        add(&config, &folder).unwrap();
        let recent = list(&config, Some(&root)).remove(0);
        assert_eq!(
            (recent.name.as_str(), recent.location.as_str()),
            ("app", "~/code")
        );
        assert_eq!(find(&config, &recent.key), Some(folder.clone()));
        assert_eq!(find(&config, folder.to_str().unwrap()), None);
        fs::remove_dir(&folder).unwrap();
        assert!(list(&config, None).is_empty());
    }
}
