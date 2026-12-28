use super::*;

#[test]
fn exclusions_apply_to_listing_and_direct_access_despite_negation() {
    let (_temp, root, workspace, id) = fixture();
    fs::write(root.join(".gitignore"), "!*\n").unwrap();
    for folder in [
        ".git",
        "node_modules",
        "target",
        "build",
        "dist",
        "vendor",
        ".ssh",
        ".aws",
        "__pycache__",
    ] {
        fs::create_dir(root.join(folder)).unwrap();
        let relative = format!("{folder}/visible");
        fs::write(root.join(&relative), "fixture").unwrap();
        assert!(workspace.list(&id, folder).is_err());
        assert!(
            workspace
                .open(&id, &relative, &mut Session::default())
                .is_err()
        );
    }
    for file in [
        ".env",
        ".env.local",
        "oauth.Token.json",
        "id_rsa",
        "KEY.PEM",
        "credentials.json",
        "secrets.yml",
        ".npmrc",
        "service-account.json",
        "cert.pfx",
    ] {
        fs::write(root.join(file), "fixture").unwrap();
        assert!(
            workspace.open(&id, file, &mut Session::default()).is_err(),
            "{file}"
        );
    }
    assert_eq!(names(&workspace, &id, ""), [".gitignore"]);
}

#[test]
fn nested_rules_are_reloaded_for_direct_requests_and_cannot_resurrect_excluded_parents() {
    let (_temp, root, workspace, id) = fixture();
    fs::create_dir_all(root.join("src/blocked")).unwrap();
    fs::write(
        root.join(".gitignore"),
        "/root.txt\n*.log\n**/blocked/\n!src/blocked/open\nsrc/**/temp?.[ch]\n",
    )
    .unwrap();
    fs::write(root.join("src/.gitignore"), "!keep.log\n/local\n").unwrap();
    for file in [
        "root.txt",
        "src/root.txt",
        "src/local",
        "src/blocked/open",
        "src/keep.log",
        "src/other.log",
        "src/temp1.c",
    ] {
        fs::write(root.join(file), "test").unwrap();
    }
    let mut session = Session::default();
    for file in [
        "root.txt",
        "src/local",
        "src/blocked/open",
        "src/other.log",
        "src/temp1.c",
    ] {
        assert!(workspace.open(&id, file, &mut session).is_err(), "{file}");
    }
    assert!(workspace.list(&id, "src/blocked").is_err());
    assert_eq!(
        names(&workspace, &id, "src"),
        [".gitignore", "keep.log", "root.txt"]
    );
    workspace.open(&id, "src/keep.log", &mut session).unwrap();
    fs::write(root.join("src/.gitignore"), "").unwrap();
    assert!(workspace.open(&id, "src/keep.log", &mut session).is_err());
}

#[test]
fn invalid_rules_fail_closed_only_on_the_requested_branch() {
    let (_temp, root, workspace, id) = fixture();
    fs::create_dir(root.join("branch")).unwrap();
    fs::write(root.join("branch/.gitignore"), [0xff]).unwrap();
    fs::write(root.join("branch/example"), "text").unwrap();
    assert_eq!(names(&workspace, &id, ""), ["branch"]);
    assert!(workspace.list(&id, "branch").is_err());
    assert!(
        workspace
            .open(&id, "branch/example", &mut Session::default())
            .is_err()
    );
}

#[test]
fn wildcard_contents_leave_the_directory_open_for_exceptions() {
    let (_temp, root, workspace, id) = fixture();
    fs::write(
        root.join(".gitignore"),
        "src/*\n!src/keep.rs\nassets/**\n!assets/keep.rs\n",
    )
    .unwrap();
    for folder in ["src", "assets"] {
        let path = root.join(folder);
        fs::create_dir(&path).unwrap();
        fs::write(path.join("keep.rs"), "keep").unwrap();
        fs::write(path.join("hidden.rs"), "hidden").unwrap();
        assert_eq!(names(&workspace, &id, folder), ["keep.rs"]);
        workspace
            .open(&id, &format!("{folder}/keep.rs"), &mut Session::default())
            .unwrap();
        assert!(
            workspace
                .open(&id, &format!("{folder}/hidden.rs"), &mut Session::default())
                .is_err()
        );
    }
}

#[test]
fn rule_budget_is_shared_across_ancestors() {
    let (_temp, root, workspace, id) = fixture();
    fs::create_dir(root.join("nested")).unwrap();
    let comments = "#".repeat(40 * 1024);
    fs::write(root.join(".gitignore"), &comments).unwrap();
    fs::write(root.join("nested/.gitignore"), &comments).unwrap();
    fs::write(root.join("nested/file"), "text").unwrap();
    assert!(workspace.list(&id, "").is_ok());
    assert!(workspace.list(&id, "nested").is_err());
    assert!(
        workspace
            .open(&id, "nested/file", &mut Session::default())
            .is_err()
    );
}
