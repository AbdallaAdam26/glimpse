mod go_request;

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

#[test]
fn workspace_files_rejects_busy_and_stale_grants_but_allows_reselection() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().canonicalize().unwrap().join("project");
    fs::create_dir(&path).unwrap();
    fs::write(path.join("demo.ts"), "fixture").unwrap();
    let state = WorkspaceState::default();
    assert!(state.files("1").is_err());
    let id = state.choose(|| Some(path.clone())).unwrap().unwrap().id;
    let scan_guard = state.enumeration.try_lock().unwrap();
    assert!(state.files(&id).is_err());
    assert!(state.read().unwrap().list(&id, "").is_ok());
    let next = state.choose(|| Some(path)).unwrap().unwrap().id;
    drop(scan_guard);
    assert!(state.files(&id).is_err());
    assert_eq!(
        serde_json::to_value(state.files(&next).unwrap()).unwrap(),
        serde_json::json!({"files":["demo.ts"],"truncated":false})
    );
}

#[test]
fn workspace_files_discards_results_when_grant_changes_before_return() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().canonicalize().unwrap().join("project");
    fs::create_dir(&path).unwrap();
    fs::write(path.join("previous.ts"), "fixture").unwrap();
    let state = WorkspaceState::default();
    let id = state.choose(|| Some(path.clone())).unwrap().unwrap().id;
    let root = state.read().unwrap().current(&id).unwrap().clone();
    let started = std::cell::Cell::new(false);
    let result = scan::collect(&root, || {
        if started.replace(true) {
            state
                .current
                .try_write()
                .unwrap()
                .select(Some(path.clone()))?;
        }
        state.read()?.current(&id).map(|_| ())
    });
    assert!(result.is_err());
    assert!(state.files(&id).is_err());
}

#[test]
fn search_workspace_requires_current_grant_and_does_not_take_a_session() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().canonicalize().unwrap().join("project");
    fs::create_dir(&path).unwrap();
    fs::write(path.join("demo.ts"), "disk").unwrap();
    let state = WorkspaceState::default();
    assert!(
        state
            .search("1", "disk", search::Options::default())
            .is_err()
    );
    let id = state.choose(|| Some(path.clone())).unwrap().unwrap().id;
    let scan_guard = state.enumeration.try_lock().unwrap();
    assert!(
        state
            .search(&id, "disk", search::Options::default())
            .is_err()
    );
    drop(scan_guard);
    let root = state.read().unwrap().current(&id).unwrap().clone();
    let candidates = state
        .search(&id, "disk", search::Options::default())
        .unwrap();
    assert_eq!(
        serde_json::to_value(candidates).unwrap()["matches"][0]["preview"],
        "disk"
    );
    let result = search::run(&root, "disk", search::Options::default(), || {
        state.choose(|| Some(path.clone()))?;
        state.read()?.current(&id).map(|_| ())
    });
    assert!(result.is_err());
    assert!(
        state
            .search(&id, "disk", search::Options::default())
            .is_err()
    );
}

#[test]
fn workspace_symbol_candidates_share_scan_slot_and_reject_stale_roots() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().canonicalize().unwrap().join("project");
    fs::create_dir(&path).unwrap();
    fs::write(path.join("demo.ts"), "function demo() {}").unwrap();
    let state = WorkspaceState::default();
    assert!(state.symbols("1", "demo", "", Some(true)).is_err());
    let id = state.choose(|| Some(path.clone())).unwrap().unwrap().id;
    let guard = state.enumeration.try_lock().unwrap();
    assert!(state.symbols(&id, "demo", ".ts", Some(true)).is_err());
    drop(guard);
    assert!(state.symbols(&id, "demo", ".ts", Some(false)).is_err());
    let exact = state.symbols(&id, "DEMO", ".ts", None).unwrap();
    assert_eq!(serde_json::json!(exact)["files"], serde_json::json!([]));
    let result = state.symbols(&id, "DEMO", ".ts", Some(true)).unwrap();
    assert_eq!(
        serde_json::json!(result)["files"][0]["relativePath"],
        "demo.ts"
    );
    let next = state.choose(|| Some(path.clone())).unwrap().unwrap().id;
    assert!(state.symbols(&id, "demo", ".ts", Some(true)).is_err());
    fs::rename(&path, temp.path().join("old")).unwrap();
    fs::create_dir(&path).unwrap();
    assert!(state.symbols(&next, "demo", "absent", Some(true)).is_err());
}

#[test]
fn overview_requires_current_grant_original_root_and_free_scan_slot() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().canonicalize().unwrap().join("project");
    fs::create_dir(&path).unwrap();
    let state = WorkspaceState::default();
    let choose = || state.choose(|| Some(path.clone())).unwrap().unwrap().id;
    let id = choose();
    let guard = state.enumeration.try_lock().unwrap();
    assert!(state.overview(&id).is_err());
    drop(guard);
    assert!(state.overview(&id).is_ok());
    let next = choose();
    assert!(state.overview(&id).is_err());
    fs::rename(&path, temp.path().join("old")).unwrap();
    fs::create_dir(&path).unwrap();
    assert!(state.overview(&next).is_err());
}
