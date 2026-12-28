use super::*;

fn keys(browser: &mut Browser, sequence: &str) {
    for ch in sequence.chars() {
        assert!(matches!(browser.handle(Key::Char(ch), 2), Action::Stay));
    }
}

#[test]
fn pins_reopen_fresh_bytes_and_preserve_folder_and_list_positions() {
    let temp = tempdir().unwrap();
    let root = temp.path();
    for dir in ["a", "b"] {
        fs::create_dir(root.join(dir)).unwrap();
        fs::write(root.join(dir).join("same.py"), dir).unwrap();
    }
    fs::write(root.join("last"), "last").unwrap();
    let mut b = Browser::new(root).unwrap();
    keys(&mut b, "p");
    assert!(b.frame(80, 4).contains("Select a file"));
    keys(&mut b, "lp");
    assert!(b.frame(80, 4).contains("* same.py"));
    keys(&mut b, "hjlphG");
    let origin = b.frame(80, 4);
    keys(&mut b, "Pj");
    assert!(b.frame(80, 3).contains("* b/same.py"));
    b.handle(Key::Escape, 2);
    assert_eq!(b.frame(80, 4), origin);
    fs::write(root.join("b/same.py"), "updated").unwrap();
    keys(&mut b, "P");
    assert!(
        matches!(b.enter(), Ok(Action::View(path, text)) if path.label == "b/same.py" && text == "updated")
    );
    assert_eq!(b.frame(80, 4), origin);
    keys(&mut b, "Pp");
    assert!(b.frame(80, 4).contains("1/1"));
    assert!(matches!(b.enter(), Ok(Action::View(_, text)) if text == "a"));
    keys(&mut b, "glpP");
    assert!(b.frame(80, 4).contains("No pins yet"));
    keys(&mut b, "Pp");
    assert_eq!(b.pins.len(), 1);
    assert_eq!(Browser::new(root).unwrap().pins.len(), 0);
}

#[test]
fn pins_reject_changed_rules_replacements_and_links_from_another_folder() {
    for change in [
        "root rule",
        "nested rule",
        "replace",
        "link",
        "hard link",
        "ancestor",
        "root",
    ] {
        let temp = tempdir().unwrap();
        let root = temp.path().join("root");
        fs::create_dir_all(root.join("src")).unwrap();
        fs::create_dir(root.join("view")).unwrap();
        let file = root.join("src/data");
        fs::write(&file, "original").unwrap();
        let mut b = Browser::new(&root).unwrap();
        keys(&mut b, "lphjlP");
        match change {
            "root rule" => fs::write(root.join(".glimpseignore"), "src/").unwrap(),
            "nested rule" => fs::write(root.join("src/.ignore"), "data").unwrap(),
            "replace" => {
                fs::write(root.join("new"), "other").unwrap();
                fs::rename(root.join("new"), &file).unwrap();
            }
            "link" => {
                fs::rename(&file, root.join("old")).unwrap();
                symlink("../old", &file).unwrap();
            }
            "hard link" => fs::hard_link(&file, root.join("copy")).unwrap(),
            "ancestor" => {
                fs::rename(root.join("src"), root.join("old")).unwrap();
                fs::create_dir(root.join("src")).unwrap();
                fs::rename(root.join("old/data"), &file).unwrap();
            }
            _ => {
                fs::rename(&root, temp.path().join("other")).unwrap();
                fs::create_dir(&root).unwrap();
                fs::rename(temp.path().join("other/src"), root.join("src")).unwrap();
            }
        }
        assert!(matches!(b.handle(Key::Enter, 2), Action::Stay), "{change}");
        assert!(b.frame(80, 4).contains("Cannot open"), "{change}");
        keys(&mut b, "pq");
        assert_eq!(b.trail.last().unwrap().name, "view");
        assert!(!b.pins.visible);
        assert_eq!(b.pins.len(), 0);
    }
}

#[test]
fn pin_limit_escaping_and_stale_listing() {
    let temp = tempdir().unwrap();
    let root = temp.path();
    fs::write(root.join("a\x1b]52;test\x07"), "a").unwrap();
    for i in 0..64 {
        fs::write(root.join(format!("f{i:02}")), "x").unwrap();
    }
    let mut b = Browser::new(root).unwrap();
    keys(&mut b, "pP");
    let frame = b.frame(80, 3);
    assert!(frame.contains("a\\x1b]52;test\\x07"));
    assert!(!frame.contains("\x1b]52"));
    keys(&mut b, "P");
    for _ in 0..64 {
        keys(&mut b, "jp");
    }
    assert_eq!(b.pins.len(), 64);
    assert!(b.frame(80, 4).contains("64 pins reached"));
    keys(&mut b, "PGpP");
    fs::write(root.join(".glimpseignore"), "f63").unwrap();
    keys(&mut b, "p");
    assert_eq!(b.pins.len(), 63);
}

#[test]
fn refreshing_cannot_retarget_an_old_pin() {
    let temp = tempdir().unwrap();
    let root = temp.path();
    fs::write(root.join("first"), "first").unwrap();
    fs::write(root.join("second"), "original").unwrap();
    let mut b = Browser::new(root).unwrap();
    keys(&mut b, "pjp");
    fs::write(root.join("next"), "replacement").unwrap();
    fs::rename(root.join("next"), root.join("second")).unwrap();
    keys(&mut b, "rp");
    assert!(b.frame(80, 4).contains("Path changed"));
    keys(&mut b, "P");
    assert!(b.enter().is_err());
    keys(&mut b, "pPpPG");
    assert!(matches!(b.enter(), Ok(Action::View(_, text)) if text == "replacement"));
}
