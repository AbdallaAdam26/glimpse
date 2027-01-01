use super::*;

#[test]
fn creates_files_and_folders_without_ever_replacing_one() {
    let (_temp, root, workspace, id) = fixture();
    assert_eq!(workspace.create(&id, "", "src", true).unwrap(), "src");
    assert_eq!(
        workspace.create(&id, "src", "a.ts", false).unwrap(),
        "src/a.ts"
    );
    fs::write(root.join("src/a.ts"), "kept").unwrap();
    for directory in [true, false] {
        let error = workspace
            .create(&id, "src", "a.ts", directory)
            .unwrap_err()
            .to_string();
        assert!(error.contains("already something called “a.ts”"), "{error}");
    }
    assert_eq!(fs::read_to_string(root.join("src/a.ts")).unwrap(), "kept");
}

#[test]
fn names_cannot_leave_the_folder_or_vanish_from_the_list() {
    let (temp, root, workspace, id) = fixture();
    fs::write(root.join("a.ts"), "a").unwrap();
    fs::write(root.join(".gitignore"), "*.log\n").unwrap();
    for name in [
        "", ".", "..", "../b", "b/c", "b\\c", "b:c", "b.", "b ", "b\n", ".env", "token.ts", "dist",
        "b.log",
    ] {
        assert!(
            workspace.create(&id, "", name, false).is_err(),
            "create {name:?}"
        );
        assert!(
            workspace.rename(&id, "a.ts", name).is_err(),
            "rename {name:?}"
        );
    }
    for path in ["", "..", "../project", "missing", "a.ts/b", "/etc/hosts"] {
        assert!(workspace.rename(&id, path, "c").is_err(), "{path:?}");
        assert!(
            workspace
                .remove(&id, path, |_| panic!("reached {path:?}"))
                .is_err()
        );
    }
    assert!(workspace.create("other", "", "b", false).is_err());
    assert_eq!(fs::read_dir(&root).unwrap().count(), 2);
    assert_eq!(fs::read_dir(temp.path()).unwrap().count(), 1);
}

#[cfg(unix)]
#[test]
fn links_are_never_followed() {
    let (temp, root, workspace, id) = fixture();
    let outside = temp.path().join("outside");
    fs::create_dir(&outside).unwrap();
    fs::write(outside.join("b"), "b").unwrap();
    std::os::unix::fs::symlink(&outside, root.join("link")).unwrap();
    assert!(workspace.create(&id, "link", "c", false).is_err());
    assert!(workspace.rename(&id, "link/b", "c").is_err());
    assert!(
        workspace
            .remove(&id, "link", |_| panic!("reached"))
            .is_err()
    );
    assert_eq!(fs::read_dir(&outside).unwrap().count(), 1);
}

#[test]
fn renaming_keeps_open_files_open_and_never_replaces_another_file() {
    let (_temp, root, workspace, id) = fixture();
    fs::create_dir(root.join("src")).unwrap();
    fs::create_dir(root.join("src2")).unwrap();
    for name in ["src/a.ts", "src/b.ts", "src2/a.ts"] {
        fs::write(root.join(name), name).unwrap();
    }
    let mut session = Session::default();
    for name in ["src/a.ts", "src2/a.ts", "src/b.ts"] {
        workspace.open(&id, name, &mut session).unwrap();
    }
    assert!(workspace.rename(&id, "src/a.ts", "b.ts").is_err());
    assert!(workspace.rename(&id, "src", "src2").is_err());
    assert_eq!(
        fs::read_to_string(root.join("src/b.ts")).unwrap(),
        "src/b.ts"
    );

    let followed = session.follow(&workspace.rename(&id, "src", "lib").unwrap());
    assert_eq!(followed.len(), 2);
    let path = root.join("lib/b.ts");
    let path = path.to_str().unwrap();
    assert_eq!(
        serde_json::to_value(&followed[0]).unwrap(),
        json!({"from": root.join("src/b.ts"), "path": path, "relativePath": "lib/b.ts"})
    );
    assert_eq!(session.active_workspace(), Some((id.as_str(), "lib/b.ts")));
    session.save(path, "src/b.ts", "saved".into()).unwrap();
    assert_eq!(fs::read_to_string(path).unwrap(), "saved");

    let followed = session.follow(&workspace.rename(&id, "lib/b.ts", "B.ts").unwrap());
    assert_eq!(followed.len(), 1);
    assert_eq!(names(&workspace, &id, "lib"), ["B.ts", "a.ts"]);
    let path = root.join("lib/B.ts");
    session
        .save(path.to_str().unwrap(), "saved", "again".into())
        .unwrap();
}

#[test]
fn removing_hands_over_one_thing_and_closes_what_was_open_in_it() {
    let (_temp, root, workspace, id) = fixture();
    fs::create_dir(root.join("src")).unwrap();
    for name in ["src/a.ts", "src.ts"] {
        fs::write(root.join(name), "").unwrap();
    }
    let mut session = Session::default();
    for name in ["src.ts", "src/a.ts"] {
        workspace.open(&id, name, &mut session).unwrap();
    }
    assert!(
        workspace
            .remove(&id, "src", |_| Err(Error::other("no")))
            .is_err()
    );
    assert!(root.join("src/a.ts").exists());
    let removed = workspace
        .remove(&id, "src", |path| fs::remove_dir_all(path))
        .unwrap();
    assert_eq!(removed, root.join("src"));
    assert_eq!(
        session.forget(&removed),
        [root.join("src/a.ts").to_str().unwrap()]
    );
    assert!(session.active_path().is_none());
    let other = root.join("src.ts");
    session.switch(other.to_str().unwrap()).unwrap();
}
