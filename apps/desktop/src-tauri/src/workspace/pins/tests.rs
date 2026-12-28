use super::*;
use serde_json::json;
use std::{fs, path::PathBuf};
use tempfile::{TempDir, tempdir};

mod guards;

struct Fixture {
    _temp: TempDir,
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
        fs::create_dir_all(root.join("src")).unwrap();
        fs::write(root.join("src/例.ts"), "🦀private source").unwrap();
        fs::write(root.join("other"), "another").unwrap();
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

    fn load(&self) -> Snapshot {
        access(&self.workspace, &self.id, &self.data, None).unwrap()
    }

    fn save(&self, revision: &str, pins: Value) -> io::Result<Snapshot> {
        access(
            &self.workspace,
            &self.id,
            &self.data,
            Some((revision.into(), pins)),
        )
    }

    fn record(&self) -> PathBuf {
        fs::read_dir(self.data.join(".workspace-pins-v1"))
            .unwrap()
            .map(|e| e.unwrap().path())
            .find(|p| p.extension().is_some_and(|ext| ext == "json"))
            .unwrap()
    }
}

fn pins() -> Value {
    json!([{"path":"src/例.ts","position":{"line":1,"column":3,"level":2}},{"path":"other"}])
}

#[test]
fn explicit_roundtrip_reselect_and_clear_keep_only_relative_metadata() {
    let mut f = Fixture::new();
    let initial = f.load();
    assert_eq!(
        json!(initial),
        json!({"revision":initial.revision,"pins":[]})
    );
    assert!(!f.data.exists());
    let saved = f.save(&initial.revision, pins()).unwrap();
    assert_eq!(json!(saved.pins), pins());
    let raw = fs::read_to_string(f.record()).unwrap();
    assert!(!raw.contains("private source") && !raw.contains(f.root.to_str().unwrap()));
    let old_id = f.id.clone();
    f.id = f
        .workspace
        .select(Some(f.root.clone()))
        .unwrap()
        .unwrap()
        .id;
    assert!(access(&f.workspace, &old_id, &f.data, None).is_err());
    assert!(
        access(
            &f.workspace,
            &old_id,
            &f.data,
            Some((saved.revision.clone(), json!([])))
        )
        .is_err()
    );
    f.workspace = Workspace::default();
    f.id = f
        .workspace
        .select(Some(f.root.clone()))
        .unwrap()
        .unwrap()
        .id;
    assert_eq!(json!(f.load()), json!(saved));
    let cleared = f.save(&saved.revision, json!([])).unwrap();
    assert!(cleared.pins.is_empty());
    assert_ne!(initial.revision, cleared.revision);
    assert!(f.save(&initial.revision, pins()).is_err());
    assert!(
        !fs::read_to_string(f.record())
            .unwrap()
            .contains("src/例.ts")
    );
    assert_eq!(
        fs::read_to_string(f.root.join("src/例.ts")).unwrap(),
        "🦀private source"
    );
}

#[test]
fn exclusions_and_missing_files_are_filtered_without_rewriting_on_load() {
    let f = Fixture::new();
    let saved = f.save(&f.load().revision, pins()).unwrap();
    let raw = fs::read(f.record()).unwrap();
    fs::write(f.root.join("src/.gitignore"), "*.ts").unwrap();
    assert_eq!(json!(f.load().pins), json!([{"path":"other"}]));
    fs::write(f.root.join(".glimpseignore"), "other").unwrap();
    assert!(f.load().pins.is_empty());
    assert_eq!(fs::read(f.record()).unwrap(), raw);
    fs::write(f.root.join("src/.gitignore"), "").unwrap();
    let filtered = f.save(&saved.revision, pins()).unwrap();
    assert_eq!(json!(filtered.pins), json!([pins()[0]]));
    fs::rename(f.root.join("src/例.ts"), f.root.join("gone")).unwrap();
    assert!(f.load().pins.is_empty());
    assert_eq!(f.load().revision, filtered.revision);
}

#[test]
fn twelve_paths_fit_and_only_one_writer_can_commit() {
    let f = Fixture::new();
    let mut items = Vec::new();
    for i in 0..12 {
        fs::write(f.root.join(i.to_string()), "").unwrap();
        items.push(json!({"path":i.to_string()}));
    }
    let saved = f.save(&f.load().revision, json!(items)).unwrap();
    assert_eq!(saved.pins.len(), 12);
    items.push(json!({"path":"other"}));
    assert!(f.save(&saved.revision, json!(items)).is_err());
    let barrier = std::sync::Barrier::new(2);
    let write = |pins| {
        barrier.wait();
        f.save(&saved.revision, pins)
    };
    std::thread::scope(|scope| {
        let other = scope.spawn(|| write(pins()));
        let mine = write(json!([]));
        let theirs = other.join().unwrap();
        assert_ne!(mine.is_ok(), theirs.is_ok());
        assert_eq!(json!(mine.or(theirs).unwrap()), json!(f.load()));
    });
}
