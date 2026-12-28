use super::*;

#[test]
fn read_only_follows_opens_and_starts_disabled_in_a_new_session() {
    let dir = tempdir().unwrap();
    let mut session = Session::default();
    assert!(!session.source_read_only());
    assert!(session.set_source_read_only(true));
    for name in ["first.ts", "second.ts"] {
        let file = dir.path().join(name);
        fs::write(&file, name).unwrap();
        let doc = session.open(Some(file)).unwrap().unwrap();
        assert!(session.source_read_only());
        assert!(session.save(&doc.path, name, "edit".into()).is_err());
        assert_eq!(read(&session, &doc.path).unwrap(), name);
        assert!(session.list_history(&doc.path).unwrap().is_empty());
    }
    assert!(!Session::default().source_read_only());
}

#[test]
fn read_only_rejects_writes_without_changing_baseline_or_history() {
    let (dir, state, path) = fixture();
    let before = state.lock().unwrap().list_history(&path).unwrap();
    assert!(state.lock().unwrap().set_source_read_only(true));
    assert!(copy(&state, &path, "draft", || panic!("unexpected picker")).is_err());
    let mut session = state.lock().unwrap();
    assert!(session.save(&path, "base", "draft".into()).is_err());
    assert_eq!(read(&session, &path).unwrap(), "base");
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    assert_eq!(session.read_history(&path, &before[0].id).unwrap(), "first");
    assert_eq!(
        serde_json::to_value(session.list_history(&path).unwrap()).unwrap(),
        serde_json::to_value(before).unwrap()
    );
    assert!(!session.set_source_read_only(false));
    assert!(!session.source_read_only());
    assert!(session.save(&path, "wrong", "draft".into()).is_err());
    session.save(&path, "base", "draft".into()).unwrap();
    assert_eq!(session.list_history(&path).unwrap().len(), 2);
    assert_eq!(read(&session, &path).unwrap(), "draft");
}

#[test]
fn read_only_invalidates_pending_copy_even_after_unlock() {
    let (dir, state, path) = fixture();
    let target = dir.path().join("copy.ts");
    for unlock in [false, true] {
        state.lock().unwrap().set_source_read_only(false);
        let result = copy(&state, &path, "draft", || {
            let mut session = state.try_lock().unwrap();
            assert!(session.set_source_read_only(true));
            if unlock {
                assert!(!session.set_source_read_only(false));
            }
            Some(target.clone())
        });
        assert!(result.is_err());
        assert!(!target.exists());
    }
    assert!(
        copy(&state, &path, "draft", || {
            assert!(!state.try_lock().unwrap().set_source_read_only(false));
            Some(target.clone())
        })
        .unwrap()
    );
    assert_eq!(fs::read_to_string(target).unwrap(), "draft");
    assert_eq!(fs::read_to_string(&path).unwrap(), "base");
    assert_eq!(state.lock().unwrap().list_history(&path).unwrap().len(), 1);
}
