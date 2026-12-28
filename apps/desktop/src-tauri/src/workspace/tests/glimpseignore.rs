use super::*;

#[test]
fn root_denials_apply_to_all_workspace_reads() {
    let (_temp, root, workspace, id) = fixture();
    fs::create_dir_all(root.join("src/blocked")).unwrap();
    let denied = [
        "root.txt",
        "!literal",
        "src/deny.ts",
        "src/blocked/x.ts",
        "src/drop.log",
    ];
    for path in denied.into_iter().chain(["src/root.txt"]) {
        fs::write(root.join(path), "needle").unwrap();
    }
    fs::write(root.join(".gitignore"), "*.log").unwrap();
    fs::write(root.join("src/.gitignore"), "!deny.ts\n!blocked/").unwrap();
    fs::write(root.join("src/.glimpseignore"), "!bad").unwrap();
    let file = root.join(".glimpseignore");
    workspace.peek(&id, "src/deny.ts").unwrap();
    assert!(!file.exists());
    let rules = "\u{feff}# comment\r\n/root.txt\r\nsrc/**/deny.ts\nblocked/\n\\!literal\n";
    fs::write(&file, rules).unwrap();
    assert_eq!(names(&workspace, &id, ""), ["src", ".gitignore"]);
    assert_eq!(names(&workspace, &id, "src"), [".gitignore", "root.txt"]);
    assert!(workspace.list(&id, "src/blocked").is_err());
    let grant = workspace.current(&id).unwrap();
    let files = json!(scan::collect(grant, || Ok(())).unwrap());
    assert_eq!(
        files["files"],
        json!([".gitignore", "src/.gitignore", "src/root.txt"])
    );
    let hits = json!(search::run(grant, "needle", search::Options::default(), || Ok(())).unwrap());
    assert_eq!(hits["matches"].as_array().unwrap().len(), 1);
    assert_eq!(hits["matches"][0]["relativePath"], "src/root.txt");
    let mut session = Session::default();
    for path in denied {
        assert!(workspace.open(&id, path, &mut session).is_err());
        assert!(workspace.peek(&id, path).is_err());
    }
    assert!(
        session
            .open(Some(root.join("src/deny.ts")))
            .unwrap()
            .is_some()
    );
    assert_eq!(fs::read_to_string(file).unwrap(), rules);
}

#[test]
fn imports_recheck_both_ends_and_parent_steps() {
    let (_temp, root, workspace, id) = fixture();
    fs::create_dir_all(root.join("src/skip")).unwrap();
    let mut source = Session::default();
    let mut target = Session::default();
    for (path, session) in [("src/main.ts", &mut source), ("src/help.ts", &mut target)] {
        fs::write(root.join(path), "export {}").unwrap();
        workspace.open(&id, path, session).unwrap();
    }
    let from = root.join("src/main.ts");
    let to = root.join("src/help.ts");
    for (rule, allowed) in [
        ("skip/", true),
        ("help.ts", false),
        ("src/main.ts", false),
        ("", true),
    ] {
        fs::write(root.join(".glimpseignore"), rule).unwrap();
        for spec in ["./help", "./help.ts", "./skip/../help"] {
            let expected = allowed && !(rule == "skip/" && spec.contains("skip"));
            assert_eq!(
                workspace
                    .peek_import(&id, from.to_str().unwrap(), spec, &source)
                    .is_ok(),
                expected,
                "{rule} {spec}"
            );
            assert_eq!(
                workspace.verify_import(&id, to.to_str().unwrap(), "src/main.ts", spec, &target),
                expected,
                "{rule} {spec}"
            );
        }
    }
}

#[test]
fn invalid_root_exclusions_block_access() {
    let (_temp, root, workspace, id) = fixture();
    fs::write(root.join("x"), "needle").unwrap();
    let at_limit = format!("#{}\n", "x".repeat(62)).repeat(1024);
    fs::write(root.join(".glimpseignore"), &at_limit).unwrap();
    fs::write(root.join(".gitignore"), &at_limit).unwrap();
    workspace.list(&id, "").unwrap();
    for input in [
        b"!x".to_vec(),
        vec![0xff],
        vec![0],
        b"[".to_vec(),
        b"x\ry".to_vec(),
        vec![b'#'; 4097],
        vec![b'\n'; 1025],
        format!("#{}\n", "x".repeat(1023)).repeat(65).into_bytes(),
    ] {
        fs::write(root.join(".glimpseignore"), input).unwrap();
        assert!(workspace.list(&id, "").is_err());
        assert!(workspace.peek(&id, "x").is_err());
        assert!(
            search::run(
                workspace.current(&id).unwrap(),
                "needle",
                search::Options::default(),
                || Ok(())
            )
            .is_err()
        );
    }
}

#[cfg(unix)]
#[test]
fn unsafe_rule_files_block_access() {
    for kind in ["link", "dangling", "hardlink", "directory"] {
        let (_temp, root, workspace, id) = fixture();
        let file = root.join(".glimpseignore");
        fs::write(root.join("x"), "ok").unwrap();
        match kind {
            "link" => std::os::unix::fs::symlink("x", file),
            "dangling" => std::os::unix::fs::symlink("missing", file),
            "hardlink" => fs::hard_link(root.join("x"), file),
            _ => fs::create_dir(file),
        }
        .unwrap();
        assert!(workspace.list(&id, "").is_err(), "{kind}");
        assert!(workspace.peek(&id, "x").is_err());
    }
}
