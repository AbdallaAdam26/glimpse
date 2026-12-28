use super::*;

fn select(browser: &mut Browser, query: &str) -> Action {
    browser.handle(Key::Palette, 4);
    for c in query.chars() {
        browser.handle(Key::Char(c), 4);
    }
    browser.handle(Key::Enter, 4)
}

#[test]
fn folder_palette_dispatches_scoped_shortcuts_and_rechecks_on_open() {
    let tmp = tempdir().unwrap();
    fs::write(tmp.path().join("main.rs"), "fn main() {}").unwrap();
    let mut browser = Browser::new(tmp.path()).unwrap();
    let prior = browser.frame(100, 8);
    for (query, title) in [
        ("guide", "Reading guide"),
        ("quick", "Quick Open"),
        ("find", "Find in Files"),
        ("symbols", "Workspace Symbols"),
        ("help", "Folder help"),
    ] {
        assert!(matches!(select(&mut browser, query), Action::Stay));
        assert!(browser.frame(100, 8).contains(title), "{title}");
        browser.handle(Key::Escape, 4);
        assert_eq!(browser.frame(100, 8), prior);
    }
    browser.handle(Key::Palette, 4);
    let frame = browser.frame(100, 30);
    assert!(!frame.contains("Parent folder") && !frame.contains("Function context"));
    fs::write(tmp.path().join(".glimpseignore"), "main.rs").unwrap();
    for c in "SELECTED".chars() {
        browser.handle(Key::Char(c), 4);
    }
    assert!(matches!(browser.handle(Key::Enter, 4), Action::Stay));
    assert!(browser.frame(100, 8).contains("Cannot open"));
}

#[test]
fn pinned_palette_filter_and_quit_do_not_leak_keys() {
    let tmp = tempdir().unwrap();
    fs::write(tmp.path().join("file"), "contents").unwrap();
    let mut browser = Browser::new(tmp.path()).unwrap();
    browser.handle(Key::Char('p'), 4);
    select(&mut browser, "pinned");
    assert!(browser.pins.visible);
    browser.handle(Key::Palette, 4);
    let frame = browser.frame(80, 16);
    assert!(frame.contains("Filter pinned") && !frame.contains("Quick Open"));
    browser.handle(Key::Escape, 4);
    select(&mut browser, "filter");
    browser.handle(Key::Palette, 4);
    assert!(browser.filter.is_some() && browser.palette.is_none());
    browser.handle(Key::Escape, 4);
    browser.handle(Key::Palette, 4);
    assert!(matches!(browser.handle(Key::Quit, 4), Action::Quit));
}
