use super::*;
use crate::files::disk::DiskRead;
use same_file::Handle;
use std::sync::atomic::AtomicBool;

fn edit(f: &Fixture, before: &str, after: &str) {
    let original = fs::read_to_string(&f.path).unwrap();
    let changed = original.replace(before, after);
    assert_ne!(original, changed);
    assert_eq!(original.len(), changed.len());
    let identity = Handle::from_path(&f.path).unwrap();
    fs::write(&f.path, changed).unwrap();
    assert_eq!(identity, Handle::from_path(&f.path).unwrap());
}

#[test]
fn in_place_edit_before_preparation_blocks_review() {
    let f = Fixture::new();
    edit(&f, "trim", "join");
    assert_eq!(
        f.review().prepare(&f.expected, f.selection(), NOW).err(),
        Some(Error::Workspace)
    );
}

#[test]
fn in_place_edit_after_preparation_never_dispatches() {
    let f = Fixture::new();
    let request = f.request();
    edit(&f, "🌱", "🌲");
    let result = request.execute(
        || Some(f.selection()),
        || NOW,
        |_, _, _| -> Result<_, ()> { panic!("stale request reached transport") },
    );
    assert_eq!(result, Err(Error::Workspace));
}

#[test]
fn in_place_edit_outside_selection_during_transport_discards_reply() {
    let f = Fixture::new();
    let result = f.run(|| {
        edit(&f, "after", "later");
        f.response()
    });
    assert_eq!(result, Err(Error::Workspace));
}

#[test]
fn cancellation_precedes_conflicting_disk_before_dispatch() {
    let f = Fixture::new();
    let request = f.request();
    request.cancellation().cancel();
    edit(&f, "trim", "join");
    let result = request.execute(
        || Some(f.selection()),
        || NOW,
        |_, _, _| -> Result<_, ()> { panic!("cancelled request reached transport") },
    );
    assert_eq!(result, Err(Error::Cancelled));
}

#[test]
fn cancellation_precedes_conflicting_disk_after_transport() {
    let f = Fixture::new();
    let request = f.request();
    let stop = request.cancellation();
    let result = request.execute(
        || Some(f.selection()),
        || NOW,
        |_, _, _| {
            edit(&f, "trim", "join");
            stop.cancel();
            Ok::<_, ()>((200, f.response().to_string().into_bytes()))
        },
    );
    assert_eq!(result, Err(Error::Cancelled));
}

#[test]
fn cancellation_during_read_takes_precedence_over_read_failure() {
    let f = Fixture::new();
    let cancelled = AtomicBool::new(false);
    let result = f.review().verified(
        &cancelled,
        |_, _| {
            cancelled.store(true, Ordering::Release);
            Err(std::io::Error::other("unavailable"))
        },
        |_, _| Ok(()),
    );
    assert_eq!(result, Err(Error::Cancelled));
}

#[test]
fn unlocked_read_rechecks_generation_grant_identity_and_exclusions() {
    for change in ["generation", "grant", "identity", "exclude"] {
        let f = Fixture::new();
        let result = f.review().verified(
            &AtomicBool::new(false),
            |handle, limit| {
                assert!(f.files.try_lock().is_ok());
                assert!(f.workspace.current.try_write().is_ok());
                assert!(f.state.try_lock().is_ok());
                let snapshot = DiskRead::read(handle, limit)?;
                match change {
                    "generation" => {
                        let mut files = f.files.try_lock().unwrap();
                        files.set_source_read_only(true);
                        files.set_source_read_only(false);
                    }
                    "grant" => {
                        f.workspace.choose(|| Some(f.root.clone())).unwrap();
                    }
                    "identity" => {
                        let old = f.root.join("old.ts");
                        fs::rename(&f.path, &old)?;
                        fs::copy(old, &f.path)?;
                    }
                    _ => fs::write(f.root.join(".glimpseignore"), FILE)?,
                }
                Ok(snapshot)
            },
            |_, _| Ok(()),
        );
        assert_eq!(result, Err(Error::Workspace), "{change}");
    }
}
