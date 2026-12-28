use super::*;
use serde_json::json;
use std::fs;
use tempfile::{TempDir, tempdir};

fn fixture() -> (TempDir, Mutex<Session>, String) {
    let dir = tempdir().unwrap();
    let path = dir.path().join("original");
    fs::write(&path, "before").unwrap();
    let mut session = Session::default();
    let doc = session.open(Some(path)).unwrap().unwrap();
    session.save(&doc.path, "before", "saved".into()).unwrap();
    (dir, Mutex::new(session), doc.path)
}

fn unchanged(session: &mut Session, path: &str, generation: u64) {
    assert_eq!(session.generation, generation);
    session.verify_active(path).unwrap();
    assert_eq!(session.active.as_ref().unwrap().document.text, "saved");
    let history = session.list_history(path).unwrap();
    assert_eq!(history.len(), 1);
    assert_eq!(
        session.read_history(path, &history[0].id).unwrap(),
        "before"
    );
    assert_eq!(fs::read_to_string(path).unwrap(), "saved");
}

#[test]
fn empty_standalone_document_saves_normally_with_empty_history_entry() {
    let dir = tempdir().unwrap();
    let state = Mutex::new(Session::default());
    let target = dir.path().join("新しい 🦀.py");
    let doc = create(&state, || {
        assert!(state.try_lock().is_ok());
        Some(target.clone())
    })
    .unwrap()
    .unwrap();
    assert_eq!(
        json!(doc),
        json!({"path":target.canonicalize().unwrap(),"text":""})
    );
    assert!(fs::read(&target).unwrap().is_empty());
    let mut session = state.lock().unwrap();
    let initial = Handle::from_path(&target).unwrap();
    assert_eq!(&initial, session.active_identity(&doc.path).unwrap());
    assert!(session.list_history(&doc.path).unwrap().is_empty());
    let text = "print('hello 🦀')\r\n";
    session.save(&doc.path, "", text.into()).unwrap();
    assert_eq!(fs::read_to_string(&target).unwrap(), text);
    session.verify_active(&doc.path).unwrap();
    assert_ne!(&initial, session.active_identity(&doc.path).unwrap());
    let history = session.list_history(&doc.path).unwrap();
    assert_eq!(history.len(), 1);
    assert_eq!(history[0].size, 0);
    assert_eq!(session.read_history(&doc.path, &history[0].id).unwrap(), "");
}

#[test]
fn cancel_collisions_and_invalid_destinations_preserve_grant_and_history() {
    let (dir, state, path) = fixture();
    let generation = state.lock().unwrap().generation;
    assert!(create(&state, || None).unwrap().is_none());
    let existing = dir.path().join("existing");
    fs::write(&existing, "winner").unwrap();
    for destination in [
        existing.clone(),
        path.clone().into(),
        dir.path().into(),
        "relative".into(),
        dir.path().join("no/missing"),
        dir.path().join("bad:name"),
        dir.path().join("../escape"),
        dir.path().join("trailing/"),
    ] {
        assert!(create(&state, || Some(destination)).is_err());
    }
    assert_eq!(fs::read_to_string(existing).unwrap(), "winner");
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 2);
    unchanged(&mut state.lock().unwrap(), &path, generation);
    let next = create(&state, || Some(dir.path().join("next")))
        .unwrap()
        .unwrap();
    let mut session = state.lock().unwrap();
    assert!(session.list_history(&next.path).unwrap().is_empty());
    assert!(session.save(&path, "saved", "bad".into()).is_err());
    assert_eq!(fs::read_to_string(&path).unwrap(), "saved");
}

#[cfg(unix)]
#[test]
fn refuses_links_redirected_parents_and_non_utf8_names() {
    use std::os::unix::{ffi::OsStrExt, fs::symlink};
    let (dir, state, path) = fixture();
    let generation = state.lock().unwrap().generation;
    let outside = tempdir().unwrap();
    symlink(outside.path(), dir.path().join("alias")).unwrap();
    symlink(&path, dir.path().join("linked")).unwrap();
    symlink(outside.path().join("missing"), dir.path().join("dangling")).unwrap();
    for name in ["alias/new", "linked", "dangling"] {
        assert!(create(&state, || Some(dir.path().join(name))).is_err());
    }
    let invalid = dir.path().join(std::ffi::OsStr::from_bytes(b"x\xff"));
    assert!(create(&state, || Some(invalid.clone())).is_err());
    assert!(!invalid.exists());
    assert_eq!(fs::read_dir(outside.path()).unwrap().count(), 0);
    unchanged(&mut state.lock().unwrap(), &path, generation);
}

mod races;
