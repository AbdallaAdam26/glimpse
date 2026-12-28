use super::*;

#[test]
fn root_denials_survive_nested_exceptions_and_stale_selections() {
    let temp = tempdir().unwrap();
    let root = temp.path();
    fs::create_dir_all(root.join("src/blocked")).unwrap();
    for path in [
        "root.txt",
        "!literal",
        "src/root.txt",
        "src/deny.ts",
        "src/drop.log",
    ] {
        fs::write(root.join(path), "needle").unwrap();
    }
    fs::write(root.join(".gitignore"), "*.log").unwrap();
    fs::write(root.join("src/.gitignore"), "!deny.ts").unwrap();
    fs::write(root.join("src/.ignore"), "!blocked/\n!deny.ts").unwrap();
    fs::write(root.join("src/.glimpseignore"), "!bad").unwrap();
    let file = root.join(".glimpseignore");
    Browser::new(root).unwrap();
    assert!(!file.exists());
    let rules = "\u{feff}# comment\r\n/root.txt\r\nsrc/**/deny.ts\nblocked/\n\\!literal\n";
    fs::write(&file, rules).unwrap();
    let mut browser = Browser::new(root).unwrap();
    assert_eq!(names(&browser), ["src"]);
    browser.enter().unwrap();
    assert_eq!(names(&browser), ["root.txt"]);
    assert!(matches!(browser.enter(), Ok(Action::View(_, _))));
    assert_eq!(fs::read_to_string(&file).unwrap(), rules);
    fs::write(&file, "src/").unwrap();
    assert!(browser.enter().is_err());
    assert_eq!(crate::open(&root.join("src/root.txt")).unwrap(), "needle");
    browser.handle(Key::Left, 5);
    assert!(browser.enter().is_err());
    browser.handle(Key::Char('r'), 5);
    assert_eq!(names(&browser), ["!literal", "root.txt"]);
}

#[test]
fn invalid_root_exclusions_block_browsing() {
    let temp = tempdir().unwrap();
    let root = temp.path();
    let at_limit = format!("#{}\n", "x".repeat(62)).repeat(1024);
    fs::write(root.join(".glimpseignore"), &at_limit).unwrap();
    fs::write(root.join(".gitignore"), &at_limit).unwrap();
    Browser::new(root).unwrap();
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
        assert!(Browser::new(root).is_err());
    }
}

#[test]
fn linked_or_special_rules_block_browsing() {
    for kind in ["link", "dangling", "hardlink", "directory"] {
        let temp = tempdir().unwrap();
        let root = temp.path();
        let file = root.join(".glimpseignore");
        fs::write(root.join("x"), "ok").unwrap();
        match kind {
            "link" => symlink("x", file),
            "dangling" => symlink("missing", file),
            "hardlink" => fs::hard_link(root.join("x"), file),
            _ => fs::create_dir(file),
        }
        .unwrap();
        assert!(Browser::new(root).is_err(), "{kind}");
    }
}
