use super::*;
use serde_json::json;
use std::{fs, path::PathBuf};
use tempfile::tempdir;

struct Fixture {
    _temp: tempfile::TempDir,
    root: PathBuf,
    data: PathBuf,
    workspace: Workspace,
    id: String,
}

impl Fixture {
    fn new() -> Self {
        let temp = tempdir().unwrap();
        let base = temp.path().canonicalize().unwrap();
        let root = base.join("project");
        fs::create_dir(&root).unwrap();
        let mut workspace = Workspace::default();
        let id = workspace.select(Some(root.clone())).unwrap().unwrap().id;
        Self {
            _temp: temp,
            root,
            data: base.join("data"),
            workspace,
            id,
        }
    }

    fn load(&self) -> io::Result<Snapshot> {
        access(&self.workspace, &self.id, &self.data, None)
    }

    fn save(&self, revision: &str, level: Value) -> io::Result<Snapshot> {
        access(
            &self.workspace,
            &self.id,
            &self.data,
            Some((revision.into(), level)),
        )
    }

    fn select(&mut self, path: PathBuf) {
        self.id = self.workspace.select(Some(path)).unwrap().unwrap().id;
    }
}

#[test]
fn missing_record_inherits_without_writing_and_reset_prevents_stale_saves() {
    let mut f = Fixture::new();
    let initial = f.load().unwrap();
    assert_eq!(
        json!(initial),
        json!({"revision":initial.revision,"level":null})
    );
    assert!(!f.data.exists());
    let mut previous = initial.revision.clone();
    for level in 1..=4 {
        let saved = f.save(&previous, json!(level)).unwrap();
        assert_eq!(
            json!(saved),
            json!({"revision":saved.revision,"level":level})
        );
        assert!(f.save(&previous, Value::Null).is_err());
        f.workspace = Workspace::default();
        f.select(f.root.clone());
        assert_eq!(f.load().unwrap(), saved);
        previous = saved.revision;
    }
    let reset = f.save(&previous, Value::Null).unwrap();
    assert_eq!(reset.level, None);
    assert_ne!(reset.revision, initial.revision);
    assert!(f.save(&initial.revision, json!(4)).is_err());
    assert!(f.save(&previous, json!(4)).is_err());
    assert_eq!(f.load().unwrap(), reset);
    assert_eq!(fs::read_dir(&f.root).unwrap().count(), 0);
}

#[test]
fn grants_and_revisions_are_scoped_to_the_original_root() {
    let mut f = Fixture::new();
    let first = f.load().unwrap();
    let saved = f.save(&first.revision, json!(2)).unwrap();
    let old_id = f.id.clone();
    f.select(f.root.clone());
    assert!(access(&f.workspace, &old_id, &f.data, None).is_err());
    assert!(
        access(
            &f.workspace,
            &old_id,
            &f.data,
            Some((saved.revision.clone(), Value::Null))
        )
        .is_err()
    );
    let other = f.root.with_file_name("other");
    fs::create_dir(&other).unwrap();
    f.select(other);
    let second = f.load().unwrap();
    assert_ne!(second.revision, first.revision);
    assert_eq!(second.level, None);
    assert!(f.save(&first.revision, json!(1)).is_err());
    f.save(&second.revision, json!(4)).unwrap();
    f.select(f.root.clone());
    assert_eq!(f.load().unwrap(), saved);
    fs::rename(&f.root, f.root.with_file_name("old")).unwrap();
    fs::create_dir(&f.root).unwrap();
    assert!(f.load().is_err());
    assert!(f.save(&saved.revision, Value::Null).is_err());
    f.select(f.root.clone());
    assert_eq!(f.load().unwrap().level, None);
    assert!(f.save(&saved.revision, Value::Null).is_err());
}

#[test]
fn invalid_inputs_and_damaged_records_are_never_overwritten() {
    let f = Fixture::new();
    let first = f.load().unwrap();
    for bad in [
        json!(-1),
        json!(0),
        json!(5),
        json!(1.0),
        json!(2.5),
        json!("3"),
        json!(true),
        json!([]),
        json!({}),
    ] {
        assert!(f.save(&first.revision, bad).is_err());
    }
    assert!(!f.data.exists());
    assert!(
        access(
            &f.workspace,
            &f.id,
            &f.root,
            Some((first.revision.clone(), json!(2)))
        )
        .is_err()
    );
    assert_eq!(fs::read_dir(&f.root).unwrap().count(), 0);
    f.save(&first.revision, json!(3)).unwrap();
    let store = Store::new(
        f.workspace.current(&f.id).unwrap(),
        &f.data,
        "workspace-level-v1",
        LIMIT,
    )
    .unwrap();
    let path = f.data.join(".workspace-level-v1").join(&store.name);
    let raw = fs::read_to_string(&path).unwrap();
    assert_eq!(
        serde_json::from_str::<Value>(&raw).unwrap(),
        json!({"workspace":store.name,"generation":1,"level":3})
    );
    for damaged in [
        raw.replace(&store.name, "other"),
        raw.replace("\"generation\":1", "\"generation\":0"),
        raw.replace(",\"level\":3", ""),
        raw.replace("\"level\":3", "\"level\":3,\"level\":4"),
        raw.replace("\"level\":3", "\"level\":3,\"extra\":1"),
        raw.replace("\"level\":3", "\"level\":0"),
        raw.replace("\"level\":3", "\"level\":1.0"),
        format!("{raw}{}", " ".repeat(LIMIT as usize)),
        String::new(),
    ] {
        fs::write(&path, &damaged).unwrap();
        assert!(f.load().is_err());
        assert!(
            f.save(&store.revision(damaged.as_bytes()), Value::Null)
                .is_err()
        );
        assert_eq!(fs::read_to_string(&path).unwrap(), damaged);
    }
}

#[test]
fn simultaneous_writers_cannot_both_commit() {
    let f = Fixture::new();
    let initial = f.load().unwrap();
    let barrier = std::sync::Barrier::new(2);
    let write = |level| {
        barrier.wait();
        f.save(&initial.revision, level)
    };
    std::thread::scope(|scope| {
        let other = scope.spawn(|| write(json!(1)));
        let mine = write(json!(4));
        let theirs = other.join().unwrap();
        assert_ne!(mine.is_ok(), theirs.is_ok());
        assert_eq!(mine.or(theirs).unwrap(), f.load().unwrap());
    });
}

#[cfg(unix)]
#[test]
fn legacy_pin_key_bytes_and_revision_are_independent_of_level_saves() {
    use crate::{storage::records, workspace::pins};
    use sha2::{Digest, Sha256};
    use std::os::unix::fs::MetadataExt;

    let f = Fixture::new();
    fs::write(f.root.join("main.rs"), "fn main() {}").unwrap();
    let meta = fs::metadata(&f.root).unwrap();
    let key = Sha256::new()
        .chain_update(b"workspace-pins-v1\0")
        .chain_update(meta.dev().to_le_bytes())
        .chain_update(meta.ino().to_le_bytes())
        .chain_update(f.root.as_os_str().as_encoded_bytes())
        .finalize();
    let name = format!("{}.json", hex::encode(key));
    let dir = f.data.join(".workspace-pins-v1");
    let items = json!([{"path":"main.rs","position":{"line":1,"column":1,"level":2}}]);
    let bytes = serde_json::to_vec(&json!({"workspace":name,"generation":7,"pins":items})).unwrap();
    let revision = hex::encode(
        Sha256::new()
            .chain_update(&name)
            .chain_update(&bytes)
            .finalize(),
    );
    let lock = records::lock_record(&dir, &name, "busy").unwrap();
    records::replace(&dir, &name, &bytes, || Ok(())).unwrap();
    drop(lock);

    let initial = f.load().unwrap();
    assert_eq!(initial.level, None);
    assert!(f.save(&revision, json!(1)).is_err());
    let saved = f.save(&initial.revision, json!(4)).unwrap();
    assert_eq!(
        json!(pins::access(&f.workspace, &f.id, &f.data, None).unwrap()),
        json!({"revision":revision,"pins":items})
    );
    assert_eq!(fs::read(dir.join(name)).unwrap(), bytes);
    pins::access(&f.workspace, &f.id, &f.data, Some((revision, json!([])))).unwrap();
    assert_eq!(f.load().unwrap(), saved);
}
