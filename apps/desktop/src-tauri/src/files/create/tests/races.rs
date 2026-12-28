use super::*;

#[test]
fn read_only_blocks_picker_and_invalidates_pending_creation_even_after_unlock() {
    let (dir, state, path) = fixture();
    let target = dir.path().join("new");
    state.lock().unwrap().set_source_read_only(true);
    assert!(create(&state, || panic!("unexpected picker")).is_err());
    for unlock in [false, true] {
        state.lock().unwrap().set_source_read_only(false);
        let pending = create(&state, || {
            let mut session = state.try_lock().unwrap();
            session.set_source_read_only(true);
            if unlock {
                session.set_source_read_only(false);
            }
            Some(target.clone())
        });
        assert!(pending.is_err());
        assert!(!target.exists());
    }
    let mut session = state.lock().unwrap();
    let generation = session.generation;
    unchanged(&mut session, &path, generation);
}

#[test]
fn reopen_save_and_competing_create_invalidate_pending_picker() {
    let (dir, state, path) = fixture();
    let target = dir.path().join("stale");
    let winner = dir.path().join("winner");
    for action in ["reopen", "save", "create"] {
        let result = create(&state, || {
            match action {
                "reopen" => {
                    state
                        .try_lock()
                        .unwrap()
                        .open(Some(path.clone().into()))
                        .unwrap();
                }
                "save" => state
                    .try_lock()
                    .unwrap()
                    .save(&path, "saved", "now".into())
                    .unwrap(),
                _ => {
                    create(&state, || Some(winner.clone())).unwrap().unwrap();
                }
            }
            Some(target.clone())
        });
        assert!(result.is_err());
        assert!(!target.exists());
    }
    assert_eq!(fs::read_to_string(&path).unwrap(), "now");
    state
        .lock()
        .unwrap()
        .verify_active(winner.canonicalize().unwrap().to_str().unwrap())
        .unwrap();
}

#[test]
fn replacement_or_intervening_write_before_activation_cannot_take_the_grant() {
    let (dir, state, previous) = fixture();
    let mut session = state.lock().unwrap();
    let generation = session.generation;
    for replace in [true, false] {
        let target = dir.path().join(if replace { "swap" } else { "edit" });
        let (path, file) = new_file::empty(&target).unwrap();
        if replace {
            fs::rename(&target, dir.path().join("moved")).unwrap();
            fs::write(&target, "").unwrap();
        } else {
            fs::write(&target, "external").unwrap();
        }
        assert!(activate(&mut session, path, file).is_err());
        unchanged(&mut session, &previous, generation);
        assert_eq!(
            fs::read_to_string(target).unwrap(),
            if replace { "" } else { "external" }
        );
    }
}

#[test]
fn replacing_an_empty_file_after_creation_rejects_the_first_save() {
    let dir = tempdir().unwrap();
    let target = dir.path().join("new");
    let state = Mutex::new(Session::default());
    let doc = create(&state, || Some(target.clone())).unwrap().unwrap();
    fs::rename(&target, dir.path().join("moved")).unwrap();
    fs::write(&target, "").unwrap();
    let mut session = state.lock().unwrap();
    assert!(session.save(&doc.path, "", "draft".into()).is_err());
    assert!(session.list_history(&doc.path).unwrap().is_empty());
    assert!(fs::read(&target).unwrap().is_empty());
}
