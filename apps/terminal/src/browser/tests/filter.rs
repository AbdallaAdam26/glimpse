use super::*;

fn type_keys(browser: &mut Browser, text: &str) {
    for c in text.chars() {
        assert!(matches!(browser.handle(Key::Char(c), 2), Action::Stay));
    }
}

#[test]
fn filter_restores_scroll_or_commits_the_mapped_selection() {
    let temp = tempdir().unwrap();
    for name in ["a", "b.txt", "c", "d.TXT", "e"] {
        fs::write(temp.path().join(name), name).unwrap();
    }
    let mut b = Browser::new(temp.path()).unwrap();
    type_keys(&mut b, "G");
    let original = b.frame(80, 4);
    type_keys(&mut b, "/tXt");
    assert!(b.frame(80, 4).contains("\x1b[7m b.txt"));
    b.handle(Key::Down, 2);
    assert!(b.frame(10, 2).contains("\x1b[7m d.TXT"));
    b.handle(Key::Escape, 2);
    assert_eq!(b.frame(80, 4), original);
    type_keys(&mut b, "/txt");
    b.handle(Key::End, 2);
    assert!(matches!(b.handle(Key::Enter, 2), Action::View(name, _) if name.label == "d.TXT"));
    assert!(b.frame(80, 4).contains("4/5   Enter"));
}

#[test]
fn filter_edits_graphemes_escapes_controls_and_never_opens_an_empty_result() {
    let temp = tempdir().unwrap();
    fs::write(temp.path().join("Ünicode\x1b]52"), "ok").unwrap();
    let mut b = Browser::new(temp.path()).unwrap();
    type_keys(&mut b, "/ü👩‍💻");
    assert!(matches!(b.handle(Key::Enter, 2), Action::Stay));
    assert!(b.frame(80, 4).contains("No matches"));
    b.handle(Key::Backspace, 2);
    let frame = b.frame(80, 4);
    assert!(frame.contains("/ü▏ 1/1"));
    assert!(frame.contains("\\x1b]52"));
    assert!(!frame.contains("\x1b]52"));
    type_keys(&mut b, "\x1b\u{202e}");
    assert!(b.frame(80, 4).contains("/ü\\u{202e}▏"));
    type_keys(&mut b, &"界".repeat(100));
    assert!(b.frame(1, 1).ends_with('▏'));
    assert!(b.frame(500, 4).contains(&format!("{}▏", "界".repeat(83))));
}

#[test]
fn filter_only_uses_snapshot_and_rechecks_changed_entries() {
    let temp = tempdir().unwrap();
    let root = temp.path();
    fs::create_dir(root.join("folder")).unwrap();
    fs::write(root.join("folder/nested"), "nested").unwrap();
    fs::write(root.join("target.txt"), "original").unwrap();
    let mut b = Browser::new(root).unwrap();
    fs::write(root.join("nested"), "new").unwrap();
    type_keys(&mut b, "/nested");
    assert!(b.frame(80, 4).contains("No matches"));
    b.handle(Key::Escape, 2);
    let original = b.frame(80, 4);
    type_keys(&mut b, "/tar");
    fs::rename(root.join("target.txt"), root.join("old")).unwrap();
    fs::write(root.join("target.txt"), "replacement").unwrap();
    assert!(matches!(b.handle(Key::Enter, 2), Action::Stay));
    assert!(b.frame(12, 2).contains("Cannot open"));
    b.handle(Key::Escape, 2);
    assert_eq!(b.frame(80, 4), original);
}

#[test]
fn filter_pin_paths_cancel_and_recheck_new_exclusions() {
    let temp = tempdir().unwrap();
    for name in ["a", "b"] {
        let dir = temp.path().join(name);
        fs::create_dir(&dir).unwrap();
        fs::write(dir.join("same"), name).unwrap();
    }
    let mut b = Browser::new(temp.path()).unwrap();
    type_keys(&mut b, "lphjlphP");
    let original = b.frame(80, 4);
    type_keys(&mut b, "/B/S");
    assert!(b.frame(80, 4).contains("\x1b[7m* b/same"));
    fs::write(temp.path().join(".glimpseignore"), "b/\n").unwrap();
    assert!(matches!(b.handle(Key::Enter, 2), Action::Stay));
    assert!(b.frame(12, 2).contains("Cannot open"));
    b.handle(Key::Escape, 2);
    assert_eq!(b.frame(80, 4), original);
}
