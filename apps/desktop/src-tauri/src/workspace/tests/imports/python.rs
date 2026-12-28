use super::*;

const SOURCE: &str = "from .helpers import foo as bar\n\ndef run():\n    return bar()\n";

pub(super) fn project(source: &str) -> Project {
    let mut p = Project::new();
    let path = p.root.join(source);
    fs::write(&path, SOURCE).unwrap();
    p.workspace.open(&p.id, source, &mut p.session).unwrap();
    p.source = path.into_os_string().into_string().unwrap();
    p
}

#[test]
fn sibling_peek_preserves_source_grant_history_and_reference_access() {
    let mut p = project("src/main.py");
    let text = "def foo():\r\n    return '例'\r\n";
    let target = p.root.join("src/helpers.py");
    fs::write(&target, text).unwrap();
    fs::write(p.root.join("helpers.py"), "wrong directory").unwrap();
    fs::write(p.root.join("src/helpers.ts"), "wrong language").unwrap();
    let edited = format!("{SOURCE}\n");
    p.session.save(&p.source, SOURCE, edited.clone()).unwrap();
    let history = p.session.list_history(&p.source).unwrap();
    p.session.set_source_read_only(true);
    let peek = p.peek(".helpers").unwrap();
    assert_eq!(
        json!(peek),
        json!({"relativePath":"src/helpers.py","text":text})
    );
    let reference = p
        .workspace
        .reference(&p.id, &p.source, &peek.relative_path, &p.session)
        .unwrap();
    assert_eq!(json!(reference), json!(peek));
    assert!(p.session.source_read_only());
    p.session.set_source_read_only(false);
    assert!(
        p.session
            .save(target.to_str().unwrap(), text, "bad".into())
            .is_err()
    );
    assert_eq!(
        json!(p.session.list_history(&p.source).unwrap()),
        json!(history)
    );
    p.session.save(&p.source, &edited, SOURCE.into()).unwrap();
    assert_eq!(fs::read_to_string(target).unwrap(), text);
}

#[test]
fn only_simple_sibling_names_from_python_sources_qualify() {
    let p = project("main.py");
    for name in [
        "_A2.py",
        "helpers.py",
        "1bad.py",
        "a-b.py",
        "é.py",
        "sub.mod.py",
        "helper.pyi",
        "secret.py",
    ] {
        fs::write(p.root.join(name), "example").unwrap();
    }
    assert_eq!(p.peek("._A2").unwrap().relative_path, "_A2.py");
    for bad in [
        "",
        ".",
        "..helpers",
        ".main",
        "helpers",
        "./helpers",
        "../helpers",
        ".helpers.py",
        ".helper",
        ".1bad",
        ".a-b",
        ".é",
        ".sub.mod",
        ".secret",
        ".helpers\0",
        ".helpers\n",
        ".src/../helpers",
        ".src\\helpers",
        ".%2fhelpers",
        "./src/main.ts",
    ] {
        assert!(p.peek(bad).is_err(), "{bad:?}");
    }
    for source in ["src/main.pyi", "src/other.ts", "src/plain.txt"] {
        let other = project(source);
        fs::write(other.root.join("src/helpers.py"), "example").unwrap();
        assert!(other.peek(".helpers").is_err());
    }
}

#[test]
fn folder_ambiguity_includes_empty_and_ignored_packages() {
    let p = project("src/main.py");
    let dir = p.root.join("src/helpers");
    fs::write(p.root.join("src/helpers.py"), "example").unwrap();
    fs::create_dir(&dir).unwrap();
    assert!(p.peek(".helpers").is_err());
    fs::write(dir.join("__init__.py"), "package").unwrap();
    fs::write(p.root.join(".glimpseignore"), "src/helpers/").unwrap();
    assert!(p.peek(".helpers").is_err());
}

#[test]
fn rejects_changed_rules_replaced_source_and_stale_workspace() {
    let mut p = project("src/main.py");
    fs::write(p.root.join("src/helpers.py"), "example").unwrap();
    for rules in [".glimpseignore", "src/.gitignore"] {
        for name in ["main.py", "helpers.py"] {
            fs::write(p.root.join(rules), name).unwrap();
            assert!(p.peek(".helpers").is_err());
        }
        fs::write(p.root.join(rules), "").unwrap();
    }
    let next = p.workspace.select(Some(p.root.clone())).unwrap().unwrap();
    assert!(p.peek(".helpers").is_err());
    p.id = next.id;
    assert!(p.peek(".helpers").is_ok());
    fs::rename(&p.source, p.root.join("previous.py")).unwrap();
    fs::write(&p.source, SOURCE).unwrap();
    assert!(p.peek(".helpers").is_err());
    let outside = p._temp.path().canonicalize().unwrap().join("external.py");
    fs::write(&outside, SOURCE).unwrap();
    fs::write(outside.with_file_name("helpers.py"), "outside").unwrap();
    p.session.open(Some(outside.clone())).unwrap();
    assert!(p.peek(".helpers").is_err());
    p.source = outside.into_os_string().into_string().unwrap();
    assert!(p.peek(".helpers").is_err());
}

#[cfg(unix)]
#[test]
fn refuses_links_including_the_ambiguous_package_path() {
    use std::os::unix::fs::symlink;
    let p = project("src/main.py");
    let outside = p._temp.path().join("outside.py");
    fs::write(&outside, "outside").unwrap();
    symlink(&outside, p.root.join("src/link.py")).unwrap();
    fs::hard_link(&outside, p.root.join("src/hard.py")).unwrap();
    fs::write(p.root.join("src/helpers.py"), "example").unwrap();
    symlink(p._temp.path(), p.root.join("src/helpers")).unwrap();
    for name in [".helpers", ".hard", ".link"] {
        assert!(p.peek(name).is_err());
    }
}

#[test]
fn enforces_text_and_peek_limits() {
    let p = project("main.py");
    let file = p.root.join("helpers.py");
    for invalid in [vec![0xff], vec![0], vec![b'x'; 512 * 1024 + 1]] {
        fs::write(&file, invalid).unwrap();
        assert!(p.peek(".helpers").is_err());
    }
    fs::write(&file, vec![b'x'; 512 * 1024]).unwrap();
    assert_eq!(p.peek(".helpers").unwrap().text.len(), 512 * 1024);
}
