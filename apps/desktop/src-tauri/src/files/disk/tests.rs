use super::*;
use std::fs;
use tempfile::{TempDir, tempdir};

fn fixture() -> (TempDir, Mutex<Session>, String) {
    let dir = tempdir().unwrap();
    let path = dir.path().join("file.ts");
    fs::write(&path, "first").unwrap();
    let mut session = Session::default();
    let path = session.open(Some(path)).unwrap().unwrap().path;
    session.save(&path, "first", "base".into()).unwrap();
    (dir, Mutex::new(session), path)
}

#[test]
fn external_edits_and_replacements_do_not_grant_saves_or_change_history() {
    let (dir, state, path) = fixture();
    let baseline = state.lock().unwrap().generation;
    let disk = "external 🦀\r\n";
    fs::write(&path, disk).unwrap();
    assert_eq!(read(&state.lock().unwrap(), &path).unwrap(), disk);
    fs::rename(&path, dir.path().join("previous")).unwrap();
    fs::write(&path, "replacement").unwrap();
    assert_eq!(read(&state.lock().unwrap(), &path).unwrap(), "replacement");
    let target = dir.path().join("copy.ts");
    let buffer = "\u{feff}local 🦀\r\n";
    assert!(copy(&state, &path, buffer, || Some(target.clone())).unwrap());
    assert_eq!(fs::read(&target).unwrap(), buffer.as_bytes());
    let mut session = state.lock().unwrap();
    assert_eq!(session.generation, baseline);
    assert_eq!(session.active.as_ref().unwrap().document.text, "base");
    let history = session.list_history(&path).unwrap();
    assert_eq!(history.len(), 1);
    assert_eq!(
        session.read_history(&path, &history[0].id).unwrap(),
        "first"
    );
    assert!(read(&session, target.to_str().unwrap()).is_err());
    assert!(session.save(&path, "replacement", "bad".into()).is_err());
    assert_eq!(fs::read_to_string(&path).unwrap(), "replacement");
    fs::write(&path, "base").unwrap();
    assert!(session.save(&path, "base", "bad".into()).is_err());
}

#[test]
fn cancellation_invalid_inputs_and_inactive_paths_leave_session_usable() {
    let (dir, state, path) = fixture();
    assert!(
        !copy(&state, &path, "draft", || {
            assert!(state.try_lock().is_ok());
            None
        })
        .unwrap()
    );
    let alias = format!("{}/./file.ts", Path::new(&path).parent().unwrap().display());
    for other in ["", "file.ts", &alias] {
        assert!(read(&state.lock().unwrap(), other).is_err());
        assert!(copy(&state, other, "draft", || panic!()).is_err());
    }
    for text in ["a\0b", &"x".repeat(SOURCE_LIMIT as usize + 1)] {
        assert!(copy(&state, &path, text, || panic!()).is_err());
    }
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    state
        .lock()
        .unwrap()
        .save(&path, "base", "after".into())
        .unwrap();
}

#[test]
fn reopened_or_saved_document_invalidates_pending_copy() {
    let (dir, state, path) = fixture();
    let target = dir.path().join("new");
    for action in 0..3 {
        assert!(
            copy(&state, &path, "draft", || {
                let mut session = state.try_lock().unwrap();
                match action {
                    0 => {
                        session.open(Some(path.clone().into())).unwrap();
                    }
                    1 => session.save(&path, "base", "saved".into()).unwrap(),
                    _ => {
                        let other = dir.path().join("other");
                        fs::write(&other, "second").unwrap();
                        session.open(Some(other)).unwrap();
                    }
                }
                Some(target.clone())
            })
            .is_err()
        );
        assert!(!target.exists());
    }
    assert!(read(&state.lock().unwrap(), &path).is_err());
    assert!(copy(&state, &path, "draft", || panic!()).is_err());
}

#[test]
fn refuses_collisions_and_cannot_recreate_missing_source() {
    let (dir, state, path) = fixture();
    let target = dir.path().join("existing");
    fs::write(&target, "winner").unwrap();
    for destination in [
        target.clone(),
        path.clone().into(),
        "relative".into(),
        dir.path().join("../escape"),
    ] {
        assert!(copy(&state, &path, "draft", || Some(destination)).is_err());
    }
    assert_eq!(fs::read_to_string(&target).unwrap(), "winner");
    assert_eq!(fs::read_to_string(&path).unwrap(), "base");
    fs::rename(&path, dir.path().join("moved")).unwrap();
    assert!(read(&state.lock().unwrap(), &path).is_err());
    assert!(copy(&state, &path, "draft", || Some(dir.path().join("file.ts"))).is_err());
    assert!(!Path::new(&path).exists());
    assert!(
        copy(&state, &path, "draft", || Some(
            dir.path().join("recovered")
        ))
        .unwrap()
    );
}

#[test]
fn rejects_invalid_oversized_and_nonregular_disk_sources() {
    let (dir, state, path) = fixture();
    let session = state.lock().unwrap();
    for bytes in [&[0xff][..], b"a\0b"] {
        fs::write(&path, bytes).unwrap();
        assert!(read(&session, &path).is_err());
    }
    fs::File::create(&path)
        .unwrap()
        .set_len(SOURCE_LIMIT + 1)
        .unwrap();
    assert!(read(&session, &path).is_err());
    fs::rename(&path, dir.path().join("large")).unwrap();
    fs::create_dir(&path).unwrap();
    assert!(read(&session, &path).is_err());
}

#[cfg(unix)]
#[test]
fn linked_sources_and_redirected_destinations_fail_closed() {
    use std::os::unix::fs::symlink;
    let (dir, state, path) = fixture();
    let other = tempdir().unwrap();
    let moved = other.path().join("source");
    fs::rename(&path, &moved).unwrap();
    fs::hard_link(&moved, &path).unwrap();
    assert!(read(&state.lock().unwrap(), &path).is_err());
    fs::rename(&path, dir.path().join("hard")).unwrap();
    symlink(&moved, &path).unwrap();
    assert!(read(&state.lock().unwrap(), &path).is_err());
    symlink(other.path(), dir.path().join("alias")).unwrap();
    symlink(other.path().join("missing"), dir.path().join("link")).unwrap();
    for dest in ["alias/new", "link"] {
        assert!(copy(&state, &path, "draft", || Some(dir.path().join(dest))).is_err());
    }
    assert_eq!(fs::read_dir(other.path()).unwrap().count(), 1);
    assert_eq!(fs::read_to_string(moved).unwrap(), "base");
}

mod read_only;
