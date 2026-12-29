use super::*;
use same_file::Handle;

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
