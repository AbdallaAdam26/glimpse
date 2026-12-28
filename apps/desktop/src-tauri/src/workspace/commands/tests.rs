use super::*;
use std::{fs, thread};

#[test]
fn listings_and_opens_can_overlap_without_allowing_a_second_picker() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().canonicalize().unwrap().join("project");
    fs::create_dir(&path).unwrap();
    fs::write(path.join("demo.ts"), "example").unwrap();
    let state = WorkspaceState::default();
    let id = state.choose(|| Some(path)).unwrap().unwrap().id;
    let reader = state.read().unwrap();
    assert!(state.current.try_write().is_err());
    thread::scope(|scope| {
        let listing = scope.spawn(|| state.current.try_read().unwrap().list(&id, "").unwrap());
        let opening = scope.spawn(|| {
            state
                .current
                .try_read()
                .unwrap()
                .open(&id, "demo.ts", &mut Session::default())
                .unwrap()
        });
        assert_eq!(listing.join().unwrap().entries[0].name, "demo.ts");
        assert_eq!(
            serde_json::to_value(opening.join().unwrap()).unwrap()["text"],
            "example"
        );
    });
    drop(reader);
    assert!(
        state
            .choose(|| {
                assert!(state.choose(|| None).is_err());
                assert_eq!(
                    state.read().unwrap().list(&id, "").unwrap().entries.len(),
                    1
                );
                None
            })
            .unwrap()
            .is_none()
    );
    assert!(state.read().unwrap().list(&id, "").is_ok());
}
