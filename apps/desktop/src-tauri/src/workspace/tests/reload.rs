use super::*;

#[test]
fn reload_requires_the_exact_opening_scope_even_after_a_save_or_reload() {
    let (_temp, root, mut workspace, id) = fixture();
    let file = root.join("demo.ts");
    let path = file.to_str().unwrap();
    fs::write(&file, "old").unwrap();
    fs::write(root.join("other.ts"), "new").unwrap();
    let mut session = Session::default();
    workspace.open(&id, "demo.ts", &mut session).unwrap();
    session.save(path, "old", "base".into()).unwrap();
    fs::write(&file, "new").unwrap();
    let scope = Some(id.as_str());
    let relative = Some("demo.ts");
    for (grant, name) in [
        (None, None),
        (scope, None),
        (None, relative),
        (Some("stale"), relative),
        (scope, Some("../demo.ts")),
        (scope, Some("other.ts")),
        (scope, Some(path)),
    ] {
        assert!(
            session
                .reload(&workspace, path, "base", "new", grant, name)
                .is_err()
        );
    }
    for rule in [".glimpseignore", ".gitignore"] {
        fs::write(root.join(rule), "demo.ts").unwrap();
        assert!(
            session
                .reload(&workspace, path, "base", "new", scope, relative)
                .is_err()
        );
        fs::write(root.join(rule), "").unwrap();
    }
    session
        .reload(&workspace, path, "base", "new", scope, relative)
        .unwrap();
    assert_eq!(session.list_history(path).unwrap().len(), 1);
    let next = workspace.select(Some(root.clone())).unwrap().unwrap();
    for grant in [scope, Some(next.id.as_str()), None] {
        assert!(
            session
                .reload(&workspace, path, "new", "new", grant, grant.and(relative))
                .is_err()
        );
    }
    session.open(Some(file.clone())).unwrap();
    assert!(
        session
            .reload(&workspace, path, "new", "new", Some(&next.id), relative)
            .is_err()
    );
    session
        .reload(&workspace, path, "new", "new", None, None)
        .unwrap();
}

#[cfg(unix)]
#[test]
fn workspace_replacement_accepts_only_eligible_reviewed_text_under_the_original_root() {
    use std::os::unix::fs::symlink;
    let (temp, root, workspace, id) = fixture();
    let file = root.join("demo.rs");
    let path = file.to_str().unwrap();
    fs::write(&file, "base").unwrap();
    let mut session = Session::default();
    workspace.open(&id, "demo.rs", &mut session).unwrap();
    session.set_source_read_only(true);
    let reload = |session: &mut Session, baseline| {
        session.reload(
            &workspace,
            path,
            baseline,
            "reviewed",
            Some(&id),
            Some("demo.rs"),
        )
    };
    let previous = temp.path().join("previous");
    fs::rename(&file, &previous).unwrap();
    fs::write(&previous, "reviewed").unwrap();
    symlink(&previous, &file).unwrap();
    assert!(reload(&mut session, "base").is_err());
    fs::rename(&file, root.join("link")).unwrap();
    fs::write(&file, "changed").unwrap();
    assert!(reload(&mut session, "base").is_err());
    fs::write(&file, "reviewed").unwrap();
    let doc = reload(&mut session, "base").unwrap();
    assert_eq!(json!(doc), json!({"path":path,"text":"reviewed"}));
    session.verify_active(path).unwrap();
    assert!(session.source_read_only());
    fs::rename(&root, temp.path().join("moved")).unwrap();
    fs::create_dir(&root).unwrap();
    fs::write(&file, "reviewed").unwrap();
    assert!(reload(&mut session, "reviewed").is_err());
    assert!(session.verify_active(path).is_err());
}
