use super::*;

fn type_term(browser: &mut Browser, query: &str) {
    browser.handle(Key::FindFiles, 2);
    for c in query.chars() {
        browser.handle(Key::Char(c), 2);
    }
}

#[test]
fn scans_only_on_enter_and_restores_selection_with_safe_excerpts() {
    let temp = tempdir().unwrap();
    let path = temp.path();
    fs::write(path.join("a"), "absent").unwrap();
    fs::write(path.join("b"), "absent").unwrap();
    let mut browser = Browser::new(path).unwrap();
    browser.handle(Key::End, 1);
    let prior = browser.frame(70, 3);
    type_term(&mut browser, "");
    browser.handle(Key::Enter, 1);
    assert!(browser.frame(70, 3).contains("Type a search term"));
    type_term(&mut browser, "É.*🦀");
    browser.handle(Key::Backspace, 1);
    assert!(browser.frame(70, 3).contains("Enter search"));
    let file = path.join("a\x1b[31m.txt");
    fs::write(
        &file,
        format!("é.*\r\nÉzz\r\n{}É.*\x1b]52;test\x07", "中".repeat(80)),
    )
    .unwrap();
    browser.handle(Key::Enter, 1);
    let frame = browser.frame(70, 3);
    assert!(frame.contains("1/1") && frame.contains("a\\x1b[31m.txt:3"));
    assert!(frame.contains("É.*\\x1b]52;test\\x07"));
    assert!(!frame.contains("\x1b]52") && !frame.contains("\x1b[31m"));
    assert!(browser.frame(18, 2).contains(":3"));
    browser.handle(Key::Char('z'), 1);
    assert!(browser.frame(70, 3).contains("Enter search"));
    browser.handle(Key::Enter, 1);
    assert!(browser.frame(70, 3).contains("No matches"));
    browser.handle(Key::Escape, 1);
    assert_eq!(browser.frame(70, 3), prior);
}

#[test]
fn exclusions_replacement_and_moved_or_missing_matches_block_open() {
    for change in [
        "ignore", "replace", "link", "line", "column", "case", "binary", "root",
    ] {
        let temp = tempdir().unwrap();
        let root = temp.path().join("root");
        fs::create_dir_all(root.join("src")).unwrap();
        let file = root.join("src/main");
        fs::write(&file, "🦀find\n").unwrap();
        fs::write(root.join(".gitignore"), "hidden").unwrap();
        fs::write(root.join("hidden"), "find").unwrap();
        symlink(&file, root.join("alias")).unwrap();
        let mut browser = Browser::new(&root).unwrap();
        type_term(&mut browser, "find");
        browser.handle(Key::Enter, 2);
        assert!(browser.frame(60, 4).contains("1/1"));
        match change {
            "ignore" => fs::write(root.join(".glimpseignore"), "src/").unwrap(),
            "replace" | "link" => {
                let old = temp.path().join("old");
                fs::rename(&file, &old).unwrap();
                if change == "link" {
                    symlink(old, &file).unwrap()
                } else {
                    fs::write(&file, "🦀find\n").unwrap()
                }
            }
            "root" => fs::rename(&root, temp.path().join("old")).unwrap(),
            "line" => fs::write(&file, "\n🦀find").unwrap(),
            "column" => fs::write(&file, "find").unwrap(),
            "binary" => fs::write(&file, "🦀find\0").unwrap(),
            _ => fs::write(&file, "🦀Find").unwrap(),
        }
        assert!(
            matches!(browser.handle(Key::Enter, 2), Action::Stay),
            "{change}"
        );
        assert!(browser.frame(60, 4).contains("Cannot open"));
        browser.handle(Key::Escape, 2);
        assert!(browser.filter.is_none());
    }
}

#[test]
fn exceeding_query_limit_cannot_run_a_silently_shortened_search() {
    let temp = tempdir().unwrap();
    let query = "é".repeat(128);
    fs::write(temp.path().join("file"), &query).unwrap();
    let mut browser = Browser::new(temp.path()).unwrap();
    type_term(&mut browser, &format!("{query}x"));
    browser.handle(Key::Enter, 2);
    assert!(browser.frame(60, 4).contains("256 UTF-8 bytes"));
    browser.handle(Key::Backspace, 2);
    browser.handle(Key::Enter, 2);
    let Action::View(source, text) = browser.handle(Key::Enter, 2) else {
        panic!()
    };
    assert_eq!(text, query);
    assert_eq!(source.hit, Some((0, 0, query)));
}
