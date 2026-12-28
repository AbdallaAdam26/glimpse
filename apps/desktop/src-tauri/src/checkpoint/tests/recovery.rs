use super::*;

fn recovery() -> Fixture {
    let mut f = Fixture::new();
    f.kind = Kind::Recovery;
    f
}

#[test]
fn recovery_and_manual_revisions_are_not_interchangeable() {
    let mut f = recovery();
    let empty = f.load();
    assert!(empty.text.is_none() && empty.saved_at.is_none());
    assert!(!f.data.exists());
    f.kind = Kind::Checkpoint;
    let manual = f.load();
    assert_ne!(empty.revision, manual.revision);
    assert!(f.save(&empty.revision, "wrong").is_err());
    let checkpoint = f.save(&manual.revision, "keep").unwrap();
    let manual_record = f.record();
    f.kind = Kind::Recovery;
    assert!(f.save(&manual.revision, "wrong").is_err());
    let draft = f.save(&empty.revision, "").unwrap();
    assert_eq!(draft.text.as_deref(), Some(""));
    assert!(draft.saved_at.is_some());
    assert!(f.clear(&checkpoint.revision).is_err());
    let cleared = f.clear(&draft.revision).unwrap();
    assert!(f.save(&empty.revision, "late").is_err());
    assert!(f.save(&draft.revision, "late").is_err());
    assert_eq!(f.load(), cleared);
    fs::write(f.record(), fs::read(manual_record).unwrap()).unwrap();
    assert!(f.run(Request::Load).is_err());
    assert!(f.clear(&cleared.revision).is_err());
    f.kind = Kind::Checkpoint;
    assert_eq!(f.load(), checkpoint);
}

#[test]
fn recovery_lock_blocks_only_the_same_record_across_writers() {
    let mut f = recovery();
    let first = f.save(&f.load().revision, "draft A").unwrap();
    let lock = fs::File::open(f.record().with_extension("json.lock")).unwrap();
    lock.try_lock().unwrap();
    assert!(f.save(&first.revision, "blocked").is_err());
    assert!(f.clear(&first.revision).is_err());
    f.kind = Kind::Checkpoint;
    let manual = f.save(&f.load().revision, "manual A").unwrap();
    f.kind = Kind::Recovery;
    let other = f.workspace.join("other.py");
    fs::write(&other, "disk B").unwrap();
    f.session.open(Some(other.clone())).unwrap();
    assert!(f.run(Request::Load).is_err());
    let original = std::mem::replace(&mut f.path, other.to_str().unwrap().into());
    let initial = f.load();
    assert!(f.save(&first.revision, "wrong").is_err());
    let second = f.save(&initial.revision, "draft B").unwrap();
    drop(lock);
    f.path = original;
    f.session.open(Some(f.path.clone().into())).unwrap();
    assert!(f.clear(&second.revision).is_err());
    assert_eq!(f.load(), first);
    f.kind = Kind::Checkpoint;
    assert_eq!(f.load(), manual);
}

#[test]
fn recovery_size_identity_and_location_guards_keep_existing_data() {
    let mut f = recovery();
    assert!(
        access(
            f.kind,
            &f.session,
            &f.path,
            &f.workspace,
            Some(&f.workspace),
            Request::Load
        )
        .is_err()
    );
    assert!(!f.workspace.join(".recovery-v1").exists());
    f.session.set_source_read_only(true);
    let text = "é".repeat(1024 * 1024);
    let draft = f.save(&f.load().revision, &text).unwrap();
    assert_eq!(draft.text.as_ref(), Some(&text));
    assert!(f.save(&draft.revision, &format!("{text}x")).is_err());
    assert!(f.save(&draft.revision, "bad\0").is_err());
    assert_eq!(f.load(), draft);
    let record = fs::read_to_string(f.record()).unwrap();
    assert!(!record.contains(&f.path));
    assert_eq!(fs::read_to_string(&f.path).unwrap(), "disk");
    f.session.set_source_read_only(false);
    f.session.save(&f.path, "disk", "edit".into()).unwrap();
    assert_eq!(f.load(), draft);
    fs::rename(&f.path, f.workspace.join("moved")).unwrap();
    assert!(f.clear(&draft.revision).is_err());
    assert_eq!(fs::read_to_string(f.record()).unwrap(), record);
}

#[cfg(unix)]
#[test]
fn recovery_is_private_and_refuses_linked_locks() {
    use std::os::unix::fs::{MetadataExt, symlink};
    let f = recovery();
    let saved = f.save(&f.load().revision, "keep").unwrap();
    let record = f.record();
    let lock = record.with_extension("json.lock");
    for path in [record.parent().unwrap(), &record, &lock] {
        assert_eq!(fs::metadata(path).unwrap().mode() & 0o077, 0);
    }
    let moved = f.data.join("moved");
    fs::rename(&lock, &moved).unwrap();
    symlink(&moved, &lock).unwrap();
    assert!(f.save(&saved.revision, "wrong").is_err());
    assert!(f.clear(&saved.revision).is_err());
    assert_eq!(f.load(), saved);
}
