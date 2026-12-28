use super::*;
use crate::files::Session;
use serde_json::json;
use std::{fs, path::PathBuf};
use tempfile::{TempDir, tempdir};

mod guards;
mod restart;

struct Fixture {
    _root: TempDir,
    workspace: PathBuf,
    path: String,
    data: PathBuf,
    session: Session,
}

impl Fixture {
    fn new() -> Self {
        let root = tempdir().unwrap();
        let base = root.path().canonicalize().unwrap();
        let workspace = base.join("project");
        fs::create_dir(&workspace).unwrap();
        let source = workspace.join("例.ts");
        fs::write(&source, "disk").unwrap();
        let mut session = Session::default();
        session.open(Some(source.clone())).unwrap();
        Self {
            _root: root,
            workspace,
            path: source.to_str().unwrap().into(),
            data: base.join("local"),
            session,
        }
    }

    fn store(&self) -> Store<'_> {
        Store::new(&self.session, &self.path, &self.data, Some(&self.workspace))
    }

    fn record(&self) -> PathBuf {
        let dir = self.data.join(".local-revisions-v1");
        fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().path())
            .find(|p| p.extension().is_some_and(|ext| ext == "json"))
            .unwrap()
    }
}

#[test]
fn commands_fit_the_native_handler() {
    fn check(_: impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool) {}
    check(tauri::generate_handler![
        crate::history::local::list_local_revisions,
        crate::history::local::save_local_revision,
        crate::history::local::delete_local_revision,
        crate::history::local::read_local_revision
    ]);
}

#[test]
fn exact_text_and_metadata_survive_source_save_and_new_session() {
    let mut f = Fixture::new();
    f.session.set_source_read_only(true);
    let store = f.store();
    let initial = store.list().unwrap();
    assert_eq!(
        json!(initial),
        json!({"revision":initial.revision,"entries":[]})
    );
    assert!(store.read(&initial.revision, "1").is_err());
    assert!(!f.data.exists());
    let text = "\u{feff}🦀\r\n未保存\rthird\n";
    let first = store.save(&initial.revision, text.into()).unwrap();
    let entry = &first.entries[0];
    assert!(entry.saved_at > 0);
    assert_eq!(
        json!(first),
        json!({"revision":first.revision,"entries":[{"id":entry.id,"savedAt":entry.saved_at,"size":text.len()}]})
    );
    let second = store.save(&first.revision, String::new()).unwrap();
    assert_eq!(second.entries[0].size, 0);
    assert_eq!(second.entries[1].id, entry.id);
    assert_eq!(
        store.read(&second.revision, &second.entries[0].id).unwrap(),
        ""
    );
    assert_eq!(fs::read_to_string(&f.path).unwrap(), "disk");
    assert!(f.session.list_history(&f.path).unwrap().is_empty());
    let raw = fs::read_to_string(f.record()).unwrap();
    assert!(!raw.contains("例.ts") && !raw.contains("disk"));
    f.session.set_source_read_only(false);
    f.session.save(&f.path, "disk", "changed".into()).unwrap();
    assert_eq!(json!(f.store().list().unwrap()), json!(second));
    assert_eq!(f.session.list_history(&f.path).unwrap().len(), 1);
    f.session = Session::default();
    f.session.open(Some(f.path.clone().into())).unwrap();
    let store = f.store();
    assert_eq!(store.read(&second.revision, &entry.id).unwrap(), text);
    assert_eq!(fs::read_to_string(f.record()).unwrap(), raw);
    let kept = store
        .delete(&second.revision, &second.entries[0].id)
        .unwrap();
    assert_eq!(json!(kept.entries), json!(first.entries));
    assert_ne!(kept.revision, first.revision);
    assert_eq!(fs::read_to_string(&f.path).unwrap(), "changed");
    assert!(f.session.list_history(&f.path).unwrap().is_empty());
}

#[test]
fn count_limit_never_evicts_and_deleted_ids_are_not_reused() {
    let f = Fixture::new();
    let store = f.store();
    let mut current = store.list().unwrap();
    for i in 0..10 {
        current = store.save(&current.revision, i.to_string()).unwrap();
    }
    let err = store.save(&current.revision, "extra".into()).err().unwrap();
    assert!(err.to_string().contains("Delete"));
    assert_eq!(json!(current), json!(store.list().unwrap()));
    let old = &current.entries[0].id;
    let removed = store.delete(&current.revision, old).unwrap();
    let added = store.save(&removed.revision, "new".into()).unwrap();
    assert_eq!(added.entries.len(), 10);
    assert!(store.read(&added.revision, old).is_err());
    assert_eq!(
        store.read(&added.revision, &added.entries[9].id).unwrap(),
        "0"
    );
}

#[test]
fn combined_limit_measures_raw_utf8_including_escaped_text() {
    let f = Fixture::new();
    let store = f.store();
    let base = store.list().unwrap();
    let first = store.save(&base.revision, "🦀".into()).unwrap();
    let rest = "é".repeat(1024 * 1024 - 3) + "\r\n";
    let full = store.save(&first.revision, rest.clone()).unwrap();
    let error = store.save(&full.revision, "x".into()).err().unwrap();
    assert!(error.to_string().contains("2 MiB"));
    assert_eq!(
        store.read(&full.revision, &full.entries[0].id).unwrap(),
        rest
    );
    let less = store.delete(&full.revision, &first.entries[0].id).unwrap();
    assert!(store.save(&less.revision, "\0".into()).is_err());
    assert!(store.save(&less.revision, "🦀".into()).is_ok());
}
