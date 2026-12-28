use super::*;

const TARGET: &str = "src/helper.rs";
const MAIN: &str = "src/main.rs";
const SPEC: &str = "self::helper";
const FUNCTION: &str = "pub fn run() {}";
const CALL: &str = "mod helper; use self::helper::run; fn start() { run(); }";

fn project() -> Project {
    let p = Project::target_with_text(TARGET, FUNCTION);
    fs::write(p.root.join(MAIN), CALL).unwrap();
    p
}

#[test]
fn verifies_all_three_sibling_importers_without_moving_the_active_grant() {
    let mut p = project();
    p.session
        .save(&p.source, FUNCTION, format!("{FUNCTION}\n"))
        .unwrap();
    let history = p.session.list_history(&p.source).unwrap();
    p.session.set_source_read_only(true);
    for caller in [MAIN, "src/lib.rs", "src/mod.rs"] {
        fs::write(p.root.join(caller), CALL).unwrap();
        assert!(p.verifies(caller, SPEC), "{caller}");
    }
    assert_eq!(
        json!(p.session.list_history(&p.source).unwrap()),
        json!(history)
    );
    assert!(p.session.source_read_only());
    assert_eq!(
        fs::read_to_string(&p.source).unwrap(),
        format!("{FUNCTION}\n")
    );
}

#[test]
fn rejects_unrelated_paths_cross_language_and_unsupported_specifiers() {
    let p = project();
    for name in [
        "main.rs",
        "src/other.rs",
        "src/main.py",
        "src/helper2.rs",
        "src/lib.RS",
    ] {
        fs::write(p.root.join(name), CALL).unwrap();
        assert!(!p.verifies(name, SPEC), "{name}");
    }
    for name in [
        TARGET,
        "src/main.ts",
        "src/../src/main.rs",
        "src//main.rs",
        "src/./main.rs",
        &p.source,
    ] {
        assert!(!p.verifies(name, SPEC), "{name}");
    }
    for spec in [
        "",
        "helper",
        "self::helper2",
        "self::main",
        "self::helper::run",
        "crate::helper",
        "self::helper as h",
        "self::*",
        "self::helper.rs",
        "self::../helper",
        "self::r#helper",
        "./helper",
        ".helper",
    ] {
        assert!(!p.verifies(MAIN, spec), "{spec}");
    }
    let p = Project::target_with_text("src/main.rs", FUNCTION);
    assert!(!p.verifies(MAIN, "self::main"));
}

#[test]
fn checks_both_paths_and_refuses_even_an_ignored_competing_module() {
    let p = project();
    for rule in [".glimpseignore", "src/.gitignore"] {
        for name in ["main.rs", "helper.rs"] {
            fs::write(p.root.join(rule), name).unwrap();
            assert!(!p.verifies(MAIN, SPEC));
        }
        fs::write(p.root.join(rule), "").unwrap();
    }
    fs::create_dir(p.root.join("src/helper")).unwrap();
    assert!(p.verifies(MAIN, SPEC));
    fs::write(p.root.join("src/helper/mod.rs"), FUNCTION).unwrap();
    assert!(!p.verifies(MAIN, SPEC));
    fs::write(p.root.join(".glimpseignore"), "src/helper/mod.rs").unwrap();
    assert!(!p.verifies(MAIN, SPEC));
}

#[test]
fn rejects_stale_workspace_wrong_active_path_and_identical_replacement() {
    let mut p = project();
    assert!(
        !p.workspace
            .verify_import(&p.id, TARGET, MAIN, SPEC, &p.session)
    );
    let fresh = p.workspace.select(Some(p.root.clone())).unwrap().unwrap();
    assert!(!p.verifies(MAIN, SPEC));
    p.id = fresh.id;
    assert!(p.verifies(MAIN, SPEC));
    fs::rename(&p.source, p.root.join("old.rs")).unwrap();
    fs::write(&p.source, FUNCTION).unwrap();
    assert!(!p.verifies(MAIN, SPEC));
}

#[test]
fn bounds_caller_and_target_at_the_peek_limit() {
    for name in [MAIN, TARGET] {
        let p = project();
        let file = p.root.join(name);
        let mut text = fs::read(&file).unwrap();
        text.resize(PEEK_LIMIT as usize, b' ');
        fs::write(&file, &text).unwrap();
        assert!(p.verifies(MAIN, SPEC));
        text.push(b' ');
        fs::write(&file, text).unwrap();
        assert!(!p.verifies(MAIN, SPEC));
    }
}

#[cfg(unix)]
#[test]
fn refuses_linked_caller_target_and_alternate_module() {
    use std::os::unix::fs::symlink;
    for name in [MAIN, TARGET] {
        let p = project();
        let path = p.root.join(name);
        let old = p.root.join("old.rs");
        fs::rename(&path, &old).unwrap();
        symlink(old, path).unwrap();
        assert!(!p.verifies(MAIN, SPEC));
    }
    let p = project();
    symlink(p.root.join("src"), p.root.join("src/helper")).unwrap();
    assert!(!p.verifies(MAIN, SPEC));
    let p = project();
    fs::hard_link(&p.source, p.root.join("src/lib.rs")).unwrap();
    assert!(!p.verifies("src/lib.rs", SPEC));
}
