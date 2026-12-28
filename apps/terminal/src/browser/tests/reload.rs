use super::*;

#[test]
fn direct_reload_requires_original_unlinked_regular_file_and_valid_text() {
    let temp = tempdir().unwrap();
    let dir = temp.path().join("dir");
    fs::create_dir(&dir).unwrap();
    let path = dir.join("demo");
    fs::write(&path, "old").unwrap();
    let file = crate::open_file(&path).unwrap();
    let reload = || reload_direct(&path, &file);
    fs::write(&path, "新\r\n").unwrap();
    assert_eq!(reload().unwrap(), "新\r\n");
    for bytes in [[0xff], [0]] {
        fs::write(&path, bytes).unwrap();
        assert!(reload().is_err());
    }
    fs::File::create(&path)
        .unwrap()
        .set_len(glimpse_core::SOURCE_LIMIT + 1)
        .unwrap();
    assert!(reload().is_err());
    fs::write(&path, "valid").unwrap();
    let alias = dir.join("alias");
    fs::hard_link(&path, &alias).unwrap();
    assert!(reload().is_err());
    fs::remove_file(&alias).unwrap();
    fs::rename(&path, &alias).unwrap();
    assert!(reload().is_err());
    symlink(&alias, &path).unwrap();
    assert!(reload().is_err());
    fs::rename(&path, dir.join("link")).unwrap();
    fs::write(&path, "replacement").unwrap();
    assert!(reload().is_err());
    fs::rename(&path, dir.join("other")).unwrap();
    fs::rename(&alias, &path).unwrap();
    assert_eq!(reload().unwrap(), "valid");
    let moved = temp.path().join("moved");
    fs::rename(&dir, &moved).unwrap();
    symlink(moved, dir).unwrap();
    assert!(reload().is_err());
}

#[test]
fn folder_and_pin_reload_recheck_original_route_and_rules() {
    for pinned in [false, true] {
        let temp = tempdir().unwrap();
        let root = temp.path().join("root");
        let src = root.join("src");
        fs::create_dir_all(&src).unwrap();
        let path = src.join("demo");
        fs::write(&path, "start").unwrap();
        let mut browser = Browser::new(&root).unwrap();
        browser.enter().unwrap();
        if pinned {
            for ch in "phP".chars() {
                browser.handle(Key::Char(ch), 5);
            }
        }
        let Action::View(source, _) = browser.enter().unwrap() else {
            panic!()
        };
        fs::write(&path, "next").unwrap();
        for rule in [
            src.join(".ignore"),
            src.join(".gitignore"),
            root.join(".glimpseignore"),
        ] {
            assert_eq!(source.reload(&browser).unwrap(), "next");
            fs::write(&rule, "demo").unwrap();
            assert!(source.reload(&browser).is_err());
            fs::write(&rule, "").unwrap();
        }
        fs::rename(&path, src.join("old")).unwrap();
        fs::write(&path, "replacement").unwrap();
        assert!(source.reload(&browser).is_err());
        fs::rename(&path, src.join("other")).unwrap();
        fs::rename(src.join("old"), &path).unwrap();
        let moved = root.join("moved");
        fs::rename(&src, &moved).unwrap();
        fs::create_dir(&src).unwrap();
        fs::rename(moved.join("demo"), &path).unwrap();
        assert!(source.reload(&browser).is_err());
    }
}
