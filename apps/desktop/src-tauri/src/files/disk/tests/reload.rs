use super::*;
use crate::workspace::Workspace;

#[test]
fn reviewed_edit_preserves_bytes_history_and_read_only_mode() {
    let (_dir, state, path) = fixture();
    let workspace = Workspace::default();
    let mut session = state.lock().unwrap();
    let id = session.list_history(&path).unwrap().remove(0).id;
    session.set_source_read_only(true);
    let text = "\u{feff}🦀\r\nnext\rlast\n";
    fs::write(&path, text).unwrap();
    let reviewed = read(&session, &path).unwrap();
    let doc = session
        .reload(&workspace, &path, "base", &reviewed, None, None)
        .unwrap();
    assert_eq!(doc.path, path);
    assert_eq!(doc.text, text);
    assert_eq!(session.read_history(&path, &id).unwrap(), "first");
    assert_eq!(session.list_history(&path).unwrap().len(), 1);
    assert!(session.source_read_only());
    assert!(session.save(&path, text, "blocked".into()).is_err());
    assert_eq!(fs::read(&path).unwrap(), text.as_bytes());
    session.set_source_read_only(false);
    assert!(session.save(&path, "base", "stale".into()).is_err());
    session.save(&path, text, "next".into()).unwrap();
    let latest = session.list_history(&path).unwrap().remove(0);
    assert_eq!(session.read_history(&path, &latest.id).unwrap(), text);
}

#[test]
fn replacement_with_reviewed_bytes_reopens_and_revokes_pending_copy() {
    let (dir, state, path) = fixture();
    let target = dir.path().join("copy.ts");
    fs::write(&path, "reviewed").unwrap();
    let reviewed = read(&state.lock().unwrap(), &path).unwrap();
    fs::rename(&path, dir.path().join("old")).unwrap();
    fs::write(&path, &reviewed).unwrap();
    assert_eq!(check(&state, &path, snapshot), Ok(Replaced));
    assert!(
        copy(&state, &path, "draft", || {
            let mut session = state.try_lock().unwrap();
            session
                .reload(&Workspace::default(), &path, "base", &reviewed, None, None)
                .unwrap();
            Some(target.clone())
        })
        .is_err()
    );
    assert!(!target.exists());
    assert_eq!(check(&state, &path, snapshot), Ok(Unchanged));
    let mut session = state.lock().unwrap();
    assert!(session.list_history(&path).unwrap().is_empty());
    assert_eq!(fs::read_to_string(&path).unwrap(), reviewed);
    session.save(&path, &reviewed, "saved".into()).unwrap();
}

#[test]
fn stale_invalid_and_unsafe_requests_never_change_the_session() {
    let (dir, state, path) = fixture();
    let workspace = Workspace::default();
    let mut session = state.lock().unwrap();
    let generation = session.generation;
    let id = session.list_history(&path).unwrap().remove(0).id;
    fs::write(&path, "new\r\n").unwrap();
    for (requested, original, reviewed) in [
        ("other", "base", "new\r\n"),
        (&path, "first", "new\r\n"),
        (&path, "base", "new\n"),
        (&path, "base", "new\0"),
        (&path, "base", &"x".repeat(SOURCE_LIMIT as usize + 1)),
    ] {
        assert!(
            session
                .reload(&workspace, requested, original, reviewed, None, None)
                .is_err()
        );
    }
    let mut reject = || {
        assert!(
            session
                .reload(&workspace, &path, "base", "new\r\n", None, None)
                .is_err()
        )
    };
    for bytes in [b"NEW\r\n".as_slice(), b"\xff", b"new\0"] {
        fs::write(&path, bytes).unwrap();
        reject();
    }
    fs::File::create(&path)
        .unwrap()
        .set_len(SOURCE_LIMIT + 1)
        .unwrap();
    reject();
    let old = dir.path().join("old");
    fs::rename(&path, &old).unwrap();
    reject();
    fs::write(&old, "new\r\n").unwrap();
    fs::hard_link(&old, &path).unwrap();
    reject();
    assert_eq!(session.generation, generation);
    assert_eq!(session.active.as_ref().unwrap().document.text, "base");
    assert_eq!(session.read_history(&path, &id).unwrap(), "first");
}
