mod changes;

use super::*;

#[test]
fn explanation_preflight_returns_only_offline_statuses() {
    let (_temp, root, workspace, id) = fixture();
    fs::create_dir(root.join("src")).unwrap();
    let relative = "src/main.ts";
    let file = root.join(relative);
    fs::write(&file, "private source").unwrap();
    let path = file.to_str().unwrap();
    let mut session = Session::default();
    workspace.open(&id, relative, &mut session).unwrap();
    session.set_source_read_only(true);
    let result = workspace
        .explanation_preflight(&id, path, relative, &session)
        .unwrap();
    assert_eq!(
        serde_json::to_value(result).unwrap(),
        json!({
            "providers": [
                {"id":"chatgpt", "status":"disabled"},
                {"id":"claude", "status":"unsupported"},
                {"id":"opencode", "status":"unsupported"},
                {"id":"opencode-go", "status":"disabled"}
            ]
        })
    );
    assert!(session.source_read_only());
    assert!(session.list_history(path).unwrap().is_empty());
}

#[test]
fn explanation_preflight_requires_the_opening_grant_and_exact_active_paths() {
    let (_temp, root, mut workspace, id) = fixture();
    let file = root.join("a.py");
    let other = root.join("b.py");
    for source in [&file, &other] {
        fs::write(source, "pass").unwrap();
    }
    let path = file.to_str().unwrap();
    let mut session = Session::default();
    session.open(Some(file.clone())).unwrap();
    assert!(
        workspace
            .explanation_preflight(&id, path, "a.py", &session)
            .is_err()
    );
    workspace.open(&id, "a.py", &mut session).unwrap();
    for (absolute, relative) in [
        (path, "b.py"),
        (path, "./a.py"),
        (other.to_str().unwrap(), "a.py"),
    ] {
        assert!(
            workspace
                .explanation_preflight(&id, absolute, relative, &session)
                .is_err()
        );
    }
    let fresh = workspace.select(Some(root)).unwrap().unwrap().id;
    for grant in [&id, &fresh] {
        assert!(
            workspace
                .explanation_preflight(grant, path, "a.py", &session)
                .is_err()
        );
    }
    workspace.open(&fresh, "a.py", &mut session).unwrap();
    workspace
        .explanation_preflight(&fresh, path, "a.py", &session)
        .unwrap();
    workspace.open(&fresh, "b.py", &mut session).unwrap();
    assert!(
        workspace
            .explanation_preflight(&fresh, path, "a.py", &session)
            .is_err()
    );
}

#[test]
fn explanation_preflight_rechecks_exclusions_and_active_identity() {
    let (_temp, root, workspace, id) = fixture();
    let file = root.join("lib.rs");
    fs::write(&file, "fn f() {}").unwrap();
    let mut session = Session::default();
    workspace.open(&id, "lib.rs", &mut session).unwrap();
    let review =
        || workspace.explanation_preflight(&id, file.to_str().unwrap(), "lib.rs", &session);
    for rule in [".gitignore", ".glimpseignore"] {
        fs::write(root.join(rule), "lib.rs\n").unwrap();
        assert!(review().is_err());
        fs::write(root.join(rule), "").unwrap();
        review().unwrap();
    }
    fs::rename(&file, root.join("previous.rs")).unwrap();
    fs::write(&file, "fn f() {}").unwrap();
    assert!(review().is_err());
}
