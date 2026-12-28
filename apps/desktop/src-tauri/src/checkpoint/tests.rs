use super::*;
use serde_json::json;
use sha2::{Digest, Sha256};
use std::{fs, path::PathBuf};
use tempfile::{TempDir, tempdir};

mod failures;
mod recovery;
mod restart;

struct Fixture {
    kind: Kind,
    _root: TempDir,
    data: PathBuf,
    workspace: PathBuf,
    path: String,
    session: Session,
}

impl Fixture {
    fn new() -> Self {
        let root = tempdir().unwrap();
        let base = root.path().canonicalize().unwrap();
        let workspace = base.join("project");
        fs::create_dir(&workspace).unwrap();
        let file = workspace.join("例.py");
        fs::write(&file, "disk").unwrap();
        let mut session = Session::default();
        session.open(Some(file.clone())).unwrap();
        Self {
            kind: Kind::Checkpoint,
            _root: root,
            data: base.join("local"),
            workspace,
            path: file.to_str().unwrap().into(),
            session,
        }
    }

    fn run(&self, request: Request) -> io::Result<Snapshot> {
        access(
            self.kind,
            &self.session,
            &self.path,
            &self.data,
            Some(&self.workspace),
            request,
        )
    }

    fn load(&self) -> Snapshot {
        self.run(Request::Load).unwrap()
    }

    fn save(&self, revision: &str, text: &str) -> io::Result<Snapshot> {
        self.run(Request::Save {
            revision: revision.into(),
            text: text.into(),
        })
    }

    fn clear(&self, revision: &str) -> io::Result<Snapshot> {
        self.run(Request::Clear {
            revision: revision.into(),
        })
    }

    fn record(&self) -> PathBuf {
        let (dir, hash) = match self.kind {
            Kind::Checkpoint => (".checkpoints-v1", Sha256::digest(self.path.as_bytes())),
            Kind::Recovery => (
                ".recovery-v1",
                Sha256::digest(format!("recovery-v1\0{}", self.path)),
            ),
        };
        self.data
            .join(dir)
            .join(format!("{}.json", hex::encode(hash)))
    }
}

#[test]
fn manual_checkpoint_survives_new_session_and_source_save_without_mutating_source_or_history() {
    let mut f = Fixture::new();
    let initial = f.load();
    assert_eq!(
        json!(initial),
        json!({"revision":initial.revision,"text":null,"savedAt":null})
    );
    assert!(!f.data.exists());
    f.session.set_source_read_only(true);
    let text = "\u{feff}未保存 🦀\r\nsecond\rthird\n";
    let saved = f.save(&initial.revision, text).unwrap();
    assert!(saved.saved_at.unwrap() > 0);
    assert_eq!(
        json!(saved),
        json!({"revision":saved.revision,"text":text,"savedAt":saved.saved_at})
    );
    assert_eq!(f.load(), saved);
    assert!(f.session.source_read_only());
    assert!(f.session.list_history(&f.path).unwrap().is_empty());
    assert_eq!(fs::read_to_string(&f.path).unwrap(), "disk");
    let record = fs::read_to_string(f.record()).unwrap();
    for hidden in [&f.path[..], "例.py", "disk"] {
        assert!(!record.contains(hidden));
    }
    f.session.set_source_read_only(false);
    f.session.save(&f.path, "disk", "changed".into()).unwrap();
    assert_eq!(f.load(), saved);
    assert_eq!(fs::read_to_string(f.record()).unwrap(), record);
    f.session = Session::default();
    f.session.open(Some(f.path.clone().into())).unwrap();
    assert_eq!(f.load(), saved);
    let cleared = f.clear(&saved.revision).unwrap();
    assert_eq!(cleared.text, None);
    assert_eq!(cleared.saved_at, None);
    assert_eq!(f.load(), cleared);
    assert!(!fs::read_to_string(f.record()).unwrap().contains("未保存"));
    assert_eq!(fs::read_to_string(&f.path).unwrap(), "changed");
}

#[test]
fn empty_draft_is_present_and_old_revisions_never_revive_after_clear() {
    let f = Fixture::new();
    let initial = f.load();
    let saved = f.save(&initial.revision, "").unwrap();
    assert_eq!(saved.text.as_deref(), Some(""));
    assert!(saved.saved_at.is_some());
    let repeated = f.save(&saved.revision, "").unwrap();
    assert_ne!(saved.revision, repeated.revision);
    assert!(f.clear(&saved.revision).is_err());
    assert!(f.save(&saved.revision, "stale").is_err());
    let clear = f.clear(&repeated.revision).unwrap();
    for stale in [initial, saved, repeated] {
        assert!(f.save(&stale.revision, "stale").is_err());
        assert!(f.clear(&stale.revision).is_err());
    }
    assert_eq!(f.load(), clear);
    assert_eq!(f.save(&clear.revision, "new").unwrap(), f.load());
}

#[test]
fn inactive_paths_replaced_files_and_other_file_revisions_are_rejected() {
    let mut f = Fixture::new();
    let initial = f.load();
    let first = f.save(&initial.revision, "first").unwrap();
    let other = f.workspace.join("other.py");
    fs::write(&other, "disk").unwrap();
    f.session.open(Some(other.clone())).unwrap();
    assert!(f.run(Request::Load).is_err());
    assert!(f.save(&first.revision, "bad").is_err());
    assert!(f.clear(&first.revision).is_err());
    let original = std::mem::replace(&mut f.path, other.to_str().unwrap().into());
    assert!(f.save(&initial.revision, "wrong").is_err());
    assert_eq!(f.load().text, None);
    f.save(&f.load().revision, "second").unwrap();
    f.path = original;
    f.session.open(Some(f.path.clone().into())).unwrap();
    assert_eq!(f.load(), first);
    fs::rename(&f.path, f.workspace.join("old")).unwrap();
    fs::write(&f.path, "disk").unwrap();
    assert!(f.run(Request::Load).is_err());
    assert!(f.clear(&first.revision).is_err());
    assert!(f.save(&first.revision, "bad").is_err());
}

#[test]
fn limit_counts_utf8_bytes_before_json_escaping() {
    let f = Fixture::new();
    let text = "🦀".repeat(524288);
    let saved = f.save(&f.load().revision, &text).unwrap();
    assert_eq!(saved.text.as_ref(), Some(&text));
    assert!(f.save(&saved.revision, &format!("{text}x")).is_err());
    assert!(f.save(&saved.revision, "binary\0").is_err());
    assert_eq!(f.load(), saved);
    let escaped = "\u{1}".repeat(2 * 1024 * 1024);
    let next = f.save(&saved.revision, &escaped).unwrap();
    assert_eq!(f.load(), next);
}

#[test]
fn checkpoint_keeps_external_edits_and_save_conflict_checks_intact() {
    let mut f = Fixture::new();
    f.session.save(&f.path, "disk", "base".into()).unwrap();
    let history = f.session.list_history(&f.path).unwrap();
    fs::write(&f.path, "external").unwrap();
    let saved = f.save(&f.load().revision, "unsaved").unwrap();
    assert_eq!(f.load(), saved);
    f.clear(&saved.revision).unwrap();
    assert!(f.session.save(&f.path, "base", "unsaved".into()).is_err());
    assert!(
        f.session
            .save(&f.path, "external", "unsaved".into())
            .is_err()
    );
    assert_eq!(fs::read_to_string(&f.path).unwrap(), "external");
    assert_eq!(
        json!(f.session.list_history(&f.path).unwrap()),
        json!(history)
    );
}
