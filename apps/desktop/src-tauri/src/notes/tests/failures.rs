use super::*;
use store::Store;

#[test]
fn lock_contention_and_failure_after_staging_preserve_the_previous_file() {
    let f = Fixture::new();
    let revision = f
        .save(&f.load().unwrap().revision, json!([note(1)]))
        .unwrap()
        .revision;
    let store = Store::new(&f.data, &f.path, None).unwrap();
    let dir = f.data.join(".notes-v1");
    let lock = fs::File::open(dir.join(".lock")).unwrap();
    lock.try_lock().unwrap();
    assert!(f.save(&revision, json!([])).is_err());
    drop(lock);
    let error = store
        .save(&revision, vec![], || Err(Error::other("changed document")))
        .unwrap_err();
    assert_eq!(error.to_string(), "changed document");
    assert_eq!(fs::read_dir(&dir).unwrap().count(), 2);
    assert_eq!(f.load().unwrap().revision, revision);
    assert!(
        store
            .save(&revision, vec![], || {
                let mut raw = fs::read(f.record())?;
                raw.push(b' ');
                fs::write(f.record(), raw)
            })
            .is_err()
    );
    assert_ne!(f.load().unwrap().revision, revision);
    assert_eq!(to_value(f.load().unwrap().notes).unwrap(), json!([note(1)]));
}

#[test]
fn corrupt_and_oversize_records_are_never_overwritten() {
    let f = Fixture::new();
    let revision = f
        .save(&f.load().unwrap().revision, json!([]))
        .unwrap()
        .revision;
    let mut oversized = fs::read(f.record()).unwrap();
    oversized.resize(6 * 1024 * 1024 + 1, b' ');
    let mut duplicate: Value = serde_json::from_slice(&fs::read(f.record()).unwrap()).unwrap();
    duplicate["notes"] = json!([note(0), note(0)]);
    let duplicate = serde_json::to_vec(&duplicate).unwrap();
    for raw in [
        &oversized[..],
        &duplicate,
        b"{",
        b"[]",
        br#"{"generation":1,"notes":[],"notes":[]}"#,
        br#"{"generation":1,"notes":[],"source":"x"}"#,
    ] {
        fs::write(f.record(), raw).unwrap();
        assert!(f.load().is_err());
        assert!(f.save(&revision, json!([])).is_err());
        assert_eq!(fs::read(f.record()).unwrap(), raw);
    }
}

#[test]
fn workspace_and_internal_document_overlap_are_refused() {
    let mut f = Fixture::new();
    let workspace = f.data.parent().unwrap().canonicalize().unwrap();
    assert!(access(&f.session, &f.path, &f.data, Some(&workspace), None).is_err());
    assert!(!f.data.exists());
    f.save(&f.load().unwrap().revision, json!([])).unwrap();
    let record = f.record();
    f.session.open(Some(record.clone())).unwrap();
    f.path = record.canonicalize().unwrap().to_str().unwrap().to_owned();
    assert!(f.load().is_err());
}

#[cfg(unix)]
#[test]
fn redirected_parents_lock_and_record_are_rejected() {
    use std::os::unix::fs::symlink;
    for name in ["", ".notes-v1", ".notes-v1/.lock", "record"] {
        let f = Fixture::new();
        let revision = f.load().unwrap().revision;
        let outside = tempdir().unwrap();
        let target = outside.path().join("target");
        fs::write(&target, "unchanged").unwrap();
        let link = match name {
            "record" => f.record(),
            "" => f.data.clone(),
            _ => f.data.join(name),
        };
        fs::create_dir_all(link.parent().unwrap()).unwrap();
        if name.is_empty() || name == ".notes-v1" {
            symlink(outside.path(), &link).unwrap();
        } else {
            symlink(&target, &link).unwrap();
        }
        if !name.ends_with(".lock") {
            assert!(f.load().is_err());
        }
        assert!(f.save(&revision, json!([])).is_err());
        assert_eq!(fs::read_to_string(target).unwrap(), "unchanged");
        assert_eq!(fs::read_dir(outside.path()).unwrap().count(), 1);
    }
}

#[test]
fn copied_records_and_positional_anchors_are_rejected() {
    let mut f = Fixture::new();
    f.save(&f.load().unwrap().revision, json!([note(0)]))
        .unwrap();
    let first_path = f.path.clone();
    let original = f.record();
    let mut data: Value = serde_json::from_slice(&fs::read(&original).unwrap()).unwrap();
    let other = f.data.join("other.ts");
    fs::write(&other, "other").unwrap();
    f.path = other.canonicalize().unwrap().to_str().unwrap().to_owned();
    f.session.open(Some(other)).unwrap();
    fs::copy(&original, f.record()).unwrap();
    assert!(f.load().is_err());
    f.path = first_path;
    f.session.open(Some(f.path.clone().into())).unwrap();
    data["notes"][0]["anchor"] = json!([1, "", "", "12345678"]);
    fs::write(&original, serde_json::to_vec(&data).unwrap()).unwrap();
    assert!(f.load().is_err());
}

#[test]
fn only_one_writer_can_commit_a_shared_revision() {
    let f = Fixture::new();
    let store = Store::new(&f.data, &f.path, None).unwrap();
    let revision = f.load().unwrap().revision;
    let start = std::sync::Barrier::new(2);
    let writer = |i| {
        let items = model::input(json!([note(i)])).unwrap();
        start.wait();
        store.save(&revision, items, || Ok(()))
    };
    std::thread::scope(|scope| {
        let other = scope.spawn(|| writer(1));
        let first = writer(0);
        let second = other.join().unwrap();
        assert_ne!(first.is_ok(), second.is_ok());
        assert_eq!(
            f.load().unwrap().revision,
            first.or(second).unwrap().revision
        );
    });
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        assert_eq!(f.record().metadata().unwrap().mode() & 0o077, 0);
        assert_eq!(
            f.record().parent().unwrap().metadata().unwrap().mode() & 0o077,
            0
        );
    }
}
