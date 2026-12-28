use super::{batch::batch, *};

const SOURCE: &str = "mod helper;\nuse self::helper::run;\nfn start() { run(); }\n";
const TARGET: &str = "pub fn run() { let _ = \"例\"; }\r\n";
const SPEC: &str = "self::helper";

fn project(path: &str) -> Project {
    let mut p = Project::new();
    fs::write(p.root.join(path), SOURCE).unwrap();
    p.workspace.open(&p.id, path, &mut p.session).unwrap();
    p.source = p.root.join(path).into_os_string().into_string().unwrap();
    p
}

fn unresolved(p: &Project) {
    assert!(p.peek(SPEC).is_err());
    assert_eq!(batch(p, &[SPEC]).unwrap(), [None]);
}

#[test]
fn sibling_peek_batch_and_reference_share_the_active_grant() {
    for path in ["main.rs", "src/lib.rs", "src/mod.rs"] {
        let mut p = project(path);
        let relative = path.replace(path.rsplit('/').next().unwrap(), "helper.rs");
        fs::write(p.root.join(&relative), TARGET).unwrap();
        fs::write(p.root.join("src/helper.ts"), "other language").unwrap();
        if path.starts_with("src/") {
            fs::write(p.root.join("helper.rs"), "wrong parent").unwrap();
        }
        p.session.set_source_read_only(true);
        let result = batch(
            &p,
            &[
                "self::missing",
                SPEC,
                "./helper",
                ".helper",
                "crate::helper",
            ],
        )
        .unwrap();
        assert_eq!(json!(result), json!([null, relative, null, null, null]));
        let peek = p.peek(SPEC).unwrap();
        assert_eq!(json!(peek), json!({"relativePath":relative,"text":TARGET}));
        let reference = p
            .workspace
            .reference(&p.id, &p.source, &peek.relative_path, &p.session)
            .unwrap();
        assert_eq!(json!(reference), json!(peek));
        assert!(p.session.source_read_only());
        assert!(p.session.list_history(&p.source).unwrap().is_empty());
        p.session.set_source_read_only(false);
        p.session
            .save(&p.source, SOURCE, format!("{SOURCE}\n"))
            .unwrap();
        assert_eq!(p.peek(SPEC).unwrap().text, TARGET);
        let target = p.root.join(&relative);
        let target_path = target.to_str().unwrap();
        assert!(
            !p.workspace
                .verify_import(&p.id, target_path, path, SPEC, &p.session)
        );
        p.workspace.open(&p.id, &relative, &mut p.session).unwrap();
        assert!(
            p.workspace
                .verify_import(&p.id, target_path, path, SPEC, &p.session)
        );
    }
}

#[test]
fn restricts_specifiers_and_importer_names() {
    let p = project("src/main.rs");
    for name in [
        "helper",
        "_Helper2",
        "_",
        "crate",
        "self",
        "super",
        "type",
        "bad-name",
        "é",
        "1bad",
        "secret",
        "helper.rs",
    ] {
        fs::write(p.root.join(format!("src/{name}.rs")), TARGET).unwrap();
    }
    assert_eq!(
        p.peek("self::_Helper2").unwrap().relative_path,
        "src/_Helper2.rs"
    );
    for spec in [
        "helper",
        "self::",
        "self::_",
        "self::crate",
        "self::self",
        "self::super",
        "self::type",
        "self::main",
        "self::bad-name",
        "self::é",
        "self::1bad",
        "self::secret",
        "self::helper.rs",
        "self::helper::run",
        "self::helper::*",
        "self::helper as alias",
        "self::r#helper",
        "self::../helper",
        "self::helper/",
        "self::helper\0",
        "self::helper\n",
        "::self::helper",
        "crate::helper",
        "super::helper",
        "./helper.rs",
        ".helper",
        &format!("self::{}", "x".repeat(4091)),
    ] {
        assert!(p.peek(spec).is_err(), "{spec:?}");
    }
    for path in [
        "src/other.rs",
        "src/notmain.rs",
        "src/main.RS",
        "src/build.rs",
    ] {
        let p = project(path);
        fs::write(p.root.join("src/helper.rs"), TARGET).unwrap();
        assert!(p.peek(SPEC).is_err());
        assert!(batch(&p, &[SPEC]).is_err());
    }
}

#[test]
fn never_falls_back_to_mod_rs_or_disregards_an_ignored_alternative() {
    let p = project("src/main.rs");
    let module = p.root.join("src/helper");
    fs::create_dir(&module).unwrap();
    fs::write(module.join("mod.rs"), TARGET).unwrap();
    unresolved(&p);
    fs::write(p.root.join("src/helper.rs"), TARGET).unwrap();
    unresolved(&p);
    fs::write(p.root.join(".gitignore"), "src/helper/mod.rs\n").unwrap();
    unresolved(&p);
    fs::rename(module.join("mod.rs"), module.join("child.rs")).unwrap();
    assert!(p.peek(SPEC).is_ok());
    fs::write(p.root.join(".glimpseignore"), "src/helper/\n").unwrap();
    unresolved(&p);
}

#[test]
fn checks_module_bytes_rules_and_source_identity_on_every_lookup() {
    let mut p = project("src/main.rs");
    let target = p.root.join("src/helper.rs");
    for bytes in [vec![0xff], vec![0], vec![b'x'; PEEK_LIMIT as usize + 1]] {
        fs::write(&target, bytes).unwrap();
        unresolved(&p);
    }
    fs::write(&target, vec![b'x'; PEEK_LIMIT as usize]).unwrap();
    assert_eq!(p.peek(SPEC).unwrap().text.len(), PEEK_LIMIT as usize);
    let rules = p.root.join(".glimpseignore");
    fs::write(&rules, "src/helper.rs").unwrap();
    unresolved(&p);
    fs::write(&rules, "src/main.rs").unwrap();
    assert!(p.peek(SPEC).is_err() && batch(&p, &[SPEC]).is_err());
    fs::write(&rules, "").unwrap();
    let fresh = p.workspace.select(Some(p.root.clone())).unwrap().unwrap();
    assert!(p.peek(SPEC).is_err() && batch(&p, &[SPEC]).is_err());
    p.id = fresh.id;
    assert!(p.peek(SPEC).is_ok());
    fs::rename(&p.source, p.root.join("src/old.rs")).unwrap();
    fs::write(&p.source, SOURCE).unwrap();
    assert!(p.peek(SPEC).is_err() && batch(&p, &[SPEC]).is_err());
}

#[cfg(unix)]
#[test]
fn refuses_links_in_both_module_locations() {
    use std::os::unix::fs::symlink;
    for link in ["helper.rs", "helper", "helper/mod.rs"] {
        let p = project("src/main.rs");
        let src = p.root.join("src");
        if link != "helper.rs" {
            fs::write(src.join("helper.rs"), TARGET).unwrap();
        }
        if link == "helper/mod.rs" {
            fs::create_dir(src.join("helper")).unwrap();
        }
        let outside = p._temp.path().join("external.rs");
        fs::write(&outside, TARGET).unwrap();
        symlink(&outside, src.join(link)).unwrap();
        unresolved(&p);
    }
}
