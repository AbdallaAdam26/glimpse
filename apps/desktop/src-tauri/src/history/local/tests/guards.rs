use super::*;

#[test]
fn stale_reads_and_updates_fail_even_after_deleting_the_last_entry() {
    let f = Fixture::new();
    let store = f.store();
    let start = store.list().unwrap();
    let saved = store.save(&start.revision, "keep".into()).unwrap();
    let id = &saved.entries[0].id;
    assert!(store.read(&start.revision, id).is_err());
    assert!(store.delete(&start.revision, id).is_err());
    assert!(store.delete(&saved.revision, "01").is_err());
    let empty = store.delete(&saved.revision, id).unwrap();
    assert_ne!(empty.revision, start.revision);
    assert!(store.save(&start.revision, "stale".into()).is_err());
    assert!(store.read(&saved.revision, id).is_err());
    assert!(store.list().unwrap().entries.is_empty());
    assert!(!fs::read_to_string(f.record()).unwrap().contains("keep"));
}

#[test]
fn concurrent_writers_cannot_both_commit() {
    let f = Fixture::new();
    let store = f.store();
    let initial = store.list().unwrap();
    let barrier = std::sync::Barrier::new(2);
    let save = |text| {
        barrier.wait();
        store.save(&initial.revision, text)
    };
    std::thread::scope(|scope| {
        let other = scope.spawn(|| save("other".into()));
        let mine = save("mine".into());
        let other = other.join().unwrap();
        assert_ne!(mine.is_ok(), other.is_ok());
        assert_eq!(json!(mine.or(other).unwrap()), json!(store.list().unwrap()));
    });
}

#[test]
fn wrong_path_workspace_overlap_and_source_replacement_reject_access() {
    let mut f = Fixture::new();
    let unsafe_store = Store::new(&f.session, &f.path, &f.workspace, Some(&f.workspace));
    assert!(unsafe_store.list().is_err());
    assert!(unsafe_store.save("", "no".into()).is_err());
    assert!(!f.workspace.join(".local-revisions-v1").exists());
    let store = f.store();
    let saved = store
        .save(&store.list().unwrap().revision, "keep".into())
        .unwrap();
    let id = &saved.entries[0].id;
    let old = fs::read(f.record()).unwrap();
    fs::rename(&f.path, f.workspace.join("old")).unwrap();
    fs::write(&f.path, "replacement").unwrap();
    assert!(store.list().is_err());
    assert!(store.save(&saved.revision, "wrong".into()).is_err());
    assert!(store.delete(&saved.revision, id).is_err());
    assert!(store.read(&saved.revision, id).is_err());
    assert_eq!(fs::read(f.record()).unwrap(), old);
    let other = f.workspace.join("other");
    fs::write(&other, "other").unwrap();
    f.session.open(Some(other.clone())).unwrap();
    assert!(f.store().list().is_err());
    let second = Store::new(
        &f.session,
        other.to_str().unwrap(),
        &f.data,
        Some(&f.workspace),
    );
    let empty = second.list().unwrap();
    assert!(empty.entries.is_empty());
    assert!(second.save(&saved.revision, "wrong".into()).is_err());
    let next = second.save(&empty.revision, "second".into()).unwrap();
    assert!(second.read(&saved.revision, id).is_err());
    assert_eq!(
        second.read(&next.revision, &next.entries[0].id).unwrap(),
        "second"
    );
}

#[test]
fn damaged_and_misplaced_records_are_preserved() {
    let f = Fixture::new();
    let store = f.store();
    let saved = store
        .save(&store.list().unwrap().revision, "keep".into())
        .unwrap();
    let path = f.record();
    let original = fs::read_to_string(&path).unwrap();
    for raw in [
        String::new(),
        original.replace(path.file_name().unwrap().to_str().unwrap(), "wrong"),
        original.replace("keep", "keep\",\"text\":\"extra"),
        original.replace("\"id\":1", "\"id\":0"),
        original.replace("\"generation\":1", "\"generation\":0"),
    ] {
        fs::write(&path, &raw).unwrap();
        assert!(store.list().is_err());
        assert!(store.save(&saved.revision, "overwrite".into()).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), raw);
    }
}

#[cfg(unix)]
#[test]
fn private_modes_and_link_rejection_protect_local_text() {
    use std::os::unix::fs::{MetadataExt, PermissionsExt, symlink};
    let f = Fixture::new();
    let store = f.store();
    let saved = store
        .save(&store.list().unwrap().revision, "private".into())
        .unwrap();
    let path = f.record();
    for p in [path.as_path(), path.parent().unwrap()] {
        assert_eq!(fs::metadata(p).unwrap().mode() & 0o077, 0);
    }
    let original = path.with_extension("old");
    fs::rename(&path, &original).unwrap();
    symlink(&original, &path).unwrap();
    assert!(store.list().is_err());
    assert!(store.delete(&saved.revision, &saved.entries[0].id).is_err());
    fs::rename(&path, path.with_extension("link")).unwrap();
    fs::rename(&original, &path).unwrap();
    fs::set_permissions(&path, fs::Permissions::from_mode(0o644)).unwrap();
    assert!(store.list().is_err());
    assert!(store.save(&saved.revision, "bad".into()).is_err());
}
