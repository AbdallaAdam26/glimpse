use super::*;
use store::Store;

#[test]
fn lock_contention_and_failed_final_verification_leave_checkpoint_intact() {
    let f = Fixture::new();
    let before = f.save(&f.load().revision, "keep").unwrap();
    let dir = f.data.join(".checkpoints-v1");
    let lock = fs::File::open(dir.join(".lock")).unwrap();
    lock.try_lock().unwrap();
    assert!(f.save(&before.revision, "blocked").is_err());
    assert!(f.clear(&before.revision).is_err());
    drop(lock);
    let store = Store::new(f.kind, &f.data, &f.path, Some(&f.workspace)).unwrap();
    let result = store.update(&before.revision, None, || {
        Err(Error::other("identity changed"))
    });
    assert_eq!(result.unwrap_err().to_string(), "identity changed");
    assert_eq!(f.load(), before);
    assert_eq!(fs::read_dir(&dir).unwrap().count(), 2);
    let mut changed = fs::read(f.record()).unwrap();
    changed.push(b' ');
    assert!(
        store
            .update(&before.revision, None, || fs::write(f.record(), &changed))
            .is_err()
    );
    assert_eq!(fs::read(f.record()).unwrap(), changed);
    assert_ne!(f.load().revision, before.revision);
    assert_eq!(fs::read_dir(dir).unwrap().count(), 2);
}

#[test]
fn only_one_of_two_writers_can_replace_a_revision() {
    let mut f = Fixture::new();
    race_writers(&f);
    f.kind = Kind::Recovery;
    race_writers(&f);
}

fn race_writers(f: &Fixture) {
    let initial = f.load();
    let barrier = std::sync::Barrier::new(2);
    let writer = |text| {
        barrier.wait();
        f.save(&initial.revision, text)
    };
    std::thread::scope(|scope| {
        let sibling = scope.spawn(|| writer("other"));
        let mine = writer("mine");
        let other = sibling.join().unwrap();
        assert_ne!(mine.is_ok(), other.is_ok());
        assert_eq!(mine.or(other).unwrap(), f.load());
    });
}

#[test]
fn storage_cannot_overlap_workspace_or_be_its_own_source() {
    let mut f = Fixture::new();
    let base = f.data.parent().unwrap();
    assert!(
        access(
            f.kind,
            &f.session,
            &f.path,
            &f.data,
            Some(base),
            Request::Load
        )
        .is_err()
    );
    assert!(!f.data.exists());
    f.save(&f.load().revision, "draft").unwrap();
    let record = f.record();
    f.session.open(Some(record.clone())).unwrap();
    f.path = record.to_str().unwrap().into();
    assert!(f.run(Request::Load).is_err());
}

#[test]
fn malformed_mismatched_and_excessive_records_are_preserved() {
    let f = Fixture::new();
    let saved = f.save(&f.load().revision, "keep").unwrap();
    let record = f.record();
    let valid = fs::read_to_string(&record).unwrap();
    for raw in [
        String::new(),
        "{".into(),
        "[]".into(),
        valid.replace("keep", "keep\",\"text\":\"duplicate"),
        valid.replace("keep", "keep\",\"extra\":\"unexpected"),
        valid.replace(record.file_name().unwrap().to_str().unwrap(), "another"),
        valid.replace("keep", &"x".repeat(2 * 1024 * 1024 + 1)),
    ] {
        fs::write(&record, &raw).unwrap();
        assert!(f.run(Request::Load).is_err());
        assert!(f.save(&saved.revision, "replace").is_err());
        assert!(f.clear(&saved.revision).is_err());
        assert_eq!(fs::read_to_string(&record).unwrap(), raw);
    }
}

#[cfg(unix)]
#[test]
fn unix_directories_records_and_locks_are_private_and_reject_links() {
    use std::os::unix::fs::{MetadataExt, symlink};
    for name in ["dir", "record", "lock", "hard", "source", "public"] {
        let f = Fixture::new();
        let saved = f.save(&f.load().revision, "keep").unwrap();
        let record = f.record();
        let dir = record.parent().unwrap();
        let lock = dir.join(".lock");
        for path in [dir, &record, &lock] {
            assert_eq!(fs::metadata(path).unwrap().mode() & 0o077, 0);
        }
        let other = f.data.join("other");
        match name {
            "hard" => fs::hard_link(&record, &other).unwrap(),
            "source" => fs::hard_link(&f.path, &other).unwrap(),
            "public" => {
                use std::os::unix::fs::PermissionsExt;
                fs::set_permissions(&record, fs::Permissions::from_mode(0o644)).unwrap();
            }
            _ => {
                let path = match name {
                    "dir" => dir,
                    "lock" => &lock,
                    _ => &record,
                };
                fs::rename(path, &other).unwrap();
                symlink(&other, path).unwrap();
            }
        }
        if name != "lock" {
            assert!(f.run(Request::Load).is_err());
        }
        assert!(f.save(&saved.revision, "bad").is_err());
        assert!(f.clear(&saved.revision).is_err());
        assert_eq!(fs::read_to_string(&f.path).unwrap(), "disk");
    }
}
