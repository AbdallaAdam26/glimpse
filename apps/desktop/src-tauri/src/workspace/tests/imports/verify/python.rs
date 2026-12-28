use super::*;

const TARGET: &str = "src/helpers.py";
const IMPORTER: &str = "src/main.py";
const FUNCTION: &str = "def foo():\n    return 1\n";
const CALL: &str = "from .helpers import foo as bar\n\ndef run():\n    return bar()\n";

fn project() -> Project {
    let p = Project::target_with_text(TARGET, FUNCTION);
    fs::write(p.root.join(IMPORTER), CALL).unwrap();
    p
}

#[test]
fn verifies_python_siblings_without_moving_the_active_grant() {
    let mut p = project();
    let updated = FUNCTION.replace('1', "2");
    p.session
        .save(&p.source, FUNCTION, updated.clone())
        .unwrap();
    let history = p.session.list_history(&p.source).unwrap();
    assert!(p.verifies(IMPORTER, ".helpers"));
    fs::write(
        p.root.join("src/plain.py"),
        "from .helpers import foo\nfoo()",
    )
    .unwrap();
    assert!(p.verifies("src/plain.py", ".helpers"));
    let caller = p.root.join(IMPORTER);
    assert!(
        p.session
            .save(caller.to_str().unwrap(), CALL, "bad".into())
            .is_err()
    );
    assert_eq!(fs::read_to_string(caller).unwrap(), CALL);
    assert_eq!(
        json!(p.session.list_history(&p.source).unwrap()),
        json!(history)
    );
    p.session
        .save(&p.source, &updated, FUNCTION.into())
        .unwrap();

    let p = Project::target_with_text("_utils2.py", FUNCTION);
    fs::write(p.root.join("app.py"), CALL.replace(".helpers", "._utils2")).unwrap();
    assert!(p.verifies("app.py", "._utils2"));
}

#[test]
fn rejects_other_modules_languages_self_traversal_and_oversized_importers() {
    let p = project();
    for name in [
        "src/other.py",
        "src/main.pyi",
        "src/secret.py",
        "main.py",
        "helpers.py",
    ] {
        fs::write(p.root.join(name), CALL).unwrap();
    }
    for importer in [
        TARGET,
        "main.py",
        "src/main.pyi",
        "src/main.ts",
        "src/secret.py",
        "src/missing.py",
        "src/../src/main.py",
        "src//main.py",
        "src/./main.py",
        &p.source,
    ] {
        assert!(!p.verifies(importer, ".helpers"), "{importer}");
    }
    for specifier in [
        "",
        "helpers",
        "..helpers",
        ".helpers.py",
        ".other",
        ".main",
        ".pkg.helpers",
        "./helpers",
        "../src/helpers",
        ".helpers\0",
        ".hélpers",
        ".helpers ",
        ".helpers/",
    ] {
        assert!(!p.verifies(IMPORTER, specifier), "{specifier:?}");
    }
    fs::write(p.root.join(IMPORTER), vec![b'x'; PEEK_LIMIT as usize + 1]).unwrap();
    assert!(!p.verifies(IMPORTER, ".helpers"));
    let p = Project::target_with_text("src/helpers.pyi", FUNCTION);
    fs::write(p.root.join(IMPORTER), CALL).unwrap();
    assert!(!p.verifies(IMPORTER, ".helpers"));
}

#[test]
fn rechecks_both_paths_and_refuses_even_an_ignored_package() {
    let p = project();
    for rules in ["src/.gitignore", ".glimpseignore"] {
        for name in ["helpers.py", "main.py"] {
            fs::write(p.root.join(rules), name).unwrap();
            assert!(!p.verifies(IMPORTER, ".helpers"));
        }
        fs::write(p.root.join(rules), "").unwrap();
    }
    assert!(p.verifies(IMPORTER, ".helpers"));
    fs::create_dir(p.root.join("src/helpers")).unwrap();
    assert!(!p.verifies(IMPORTER, ".helpers"));
    fs::write(p.root.join("src/helpers/__init__.py"), FUNCTION).unwrap();
    fs::write(p.root.join(".glimpseignore"), "src/helpers/").unwrap();
    assert!(!p.verifies(IMPORTER, ".helpers"));
}

#[test]
fn requires_the_exact_current_workspace_and_active_python_identity() {
    let mut p = project();
    assert!(
        !p.workspace
            .verify_import(&p.id, TARGET, IMPORTER, ".helpers", &p.session)
    );
    assert!(!p.workspace.verify_import(
        &p.id,
        &p.source,
        IMPORTER,
        ".helpers",
        &Session::default()
    ));
    let fresh = p.workspace.select(Some(p.root.clone())).unwrap().unwrap();
    assert!(!p.verifies(IMPORTER, ".helpers"));
    p.id = fresh.id;
    assert!(p.verifies(IMPORTER, ".helpers"));
    fs::rename(&p.source, p.root.join("src/previous.py")).unwrap();
    fs::write(&p.source, FUNCTION).unwrap();
    assert!(!p.verifies(IMPORTER, ".helpers"));
    p.workspace.open(&p.id, TARGET, &mut p.session).unwrap();
    let other = p._temp.path().canonicalize().unwrap().join("other");
    fs::create_dir_all(other.join("src")).unwrap();
    fs::write(other.join(TARGET), FUNCTION).unwrap();
    fs::write(other.join(IMPORTER), CALL).unwrap();
    p.id = p.workspace.select(Some(other)).unwrap().unwrap().id;
    assert!(!p.verifies(IMPORTER, ".helpers"));
}

#[cfg(unix)]
#[test]
fn rejects_linked_importer_target_and_package_aliases() {
    use std::os::unix::fs::symlink;
    let p = project();
    symlink(&p.source, p.root.join("src/alias.py")).unwrap();
    symlink(p.root.join(IMPORTER), p.root.join("src/link.py")).unwrap();
    assert!(!p.verifies("src/alias.py", ".helpers"));
    assert!(!p.verifies("src/link.py", ".helpers"));
    symlink(p._temp.path(), p.root.join("src/helpers")).unwrap();
    assert!(!p.verifies(IMPORTER, ".helpers"));

    let p = project();
    fs::hard_link(&p.source, p.root.join("src/same.py")).unwrap();
    assert!(!p.verifies("src/same.py", ".helpers"));
    assert!(!p.verifies(IMPORTER, ".helpers"));
}
