use super::*;

#[test]
fn paths_only_respect_rules_and_reject_binary_on_enter() {
    let temp = tempdir().unwrap();
    let path = temp.path();
    for name in ["src", "target", "blocked"] {
        fs::create_dir(path.join(name)).unwrap();
        fs::write(path.join(name).join("binary"), [0]).unwrap();
    }
    fs::write(path.join(".glimpseignore"), "blocked/\n*.log").unwrap();
    fs::write(path.join(".gitignore"), "*.bak").unwrap();
    fs::write(path.join("src/.ignore"), "*.tmp\n!*.log").unwrap();
    for name in ["a.tmp", "a.log", "a.bak", ".hidden", "hard"] {
        fs::write(path.join("src").join(name), "").unwrap();
    }
    fs::hard_link(path.join("src/hard"), path.join("second")).unwrap();
    symlink(path.join("src"), path.join("linked")).unwrap();
    symlink(path.join("src/binary"), path.join("link")).unwrap();
    let _socket = UnixListener::bind(path.join("socket")).unwrap();
    let mut browser = Browser::new(path).unwrap();
    browser.handle(Key::QuickOpen, 4);
    let frame = browser.frame(80, 6);
    assert!(frame.contains("src/binary") && frame.contains("1/1"));
    assert!(matches!(browser.handle(Key::Enter, 4), Action::Stay));
    assert!(browser.frame(80, 6).contains("Cannot open"));
    browser.handle(Key::Escape, 4);
    symlink(path.join(".gitignore"), path.join("src/.gitignore")).unwrap();
    browser.handle(Key::QuickOpen, 4);
    assert!(browser.frame(40, 4).contains("Partial"));
    assert!(browser.frame(16, 2).contains("Partial"));
    assert!(browser.frame(6, 1).contains("!/"));
    assert!(browser.frame(40, 4).contains("No matches"));
}

#[test]
fn rechecks_root_parent_file_and_exclusions_after_scan() {
    for change in ["root", "parent", "file", "link", "rule"] {
        let temp = tempdir().unwrap();
        let root = temp.path().join("root");
        let dir = root.join("src");
        let file = dir.join("a");
        fs::create_dir_all(&dir).unwrap();
        fs::write(&file, "initial").unwrap();
        let mut browser = Browser::new(&root).unwrap();
        browser.handle(Key::QuickOpen, 3);
        assert!(browser.frame(50, 5).contains("src/a"));
        let saved = temp.path().join("old");
        match change {
            "root" => fs::rename(&root, &saved).unwrap(),
            "parent" => fs::rename(&dir, &saved).unwrap(),
            "file" | "link" => fs::rename(&file, &saved).unwrap(),
            _ => fs::write(root.join(".glimpseignore"), "src/a").unwrap(),
        }
        fs::create_dir_all(&dir).unwrap();
        if change == "link" {
            symlink(&saved, &file).unwrap();
        } else {
            fs::write(&file, "other").unwrap();
        }
        assert!(
            matches!(browser.handle(Key::Enter, 3), Action::Stay),
            "{change}"
        );
        assert!(browser.frame(60, 5).contains("Cannot open"));
        assert!(browser.filter.is_some());
    }
}

#[test]
fn escaped_paths_live_filter_and_return_preserve_browser_position() {
    let temp = tempdir().unwrap();
    let path = temp.path();
    fs::create_dir(path.join("src")).unwrap();
    for name in ["a", "b", "c", "src/é\x1b[31m.rs"] {
        fs::write(path.join(name), "ok").unwrap();
    }
    let mut browser = Browser::new(path).unwrap();
    browser.handle(Key::End, 1);
    let before = browser.frame(40, 3);
    browser.handle(Key::QuickOpen, 1);
    for c in "SRC/É?".chars() {
        browser.handle(Key::Char(c), 1);
    }
    assert!(matches!(browser.handle(Key::Enter, 1), Action::Stay));
    assert!(browser.frame(30, 3).contains("No matches"));
    browser.handle(Key::Backspace, 1);
    let frame = browser.frame(40, 3);
    assert!(frame.contains("src/é\\x1b[31m.rs"));
    assert!(!frame.contains("\x1b[31m"));
    assert!(browser.frame(6, 2).contains(".rs"));
    let Action::View(source, text) = browser.handle(Key::Enter, 1) else {
        panic!()
    };
    assert_eq!(source.label, "src/é\x1b[31m.rs");
    assert_eq!(text, "ok");
    assert_eq!(browser.frame(40, 3), before);
}
