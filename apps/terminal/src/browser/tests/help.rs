use super::*;

#[test]
fn folder_and_pin_help_preserve_both_positions_and_filters() {
    let temp = tempdir().unwrap();
    for name in ["a", "b", "c", "d"] {
        fs::write(temp.path().join(name), name).unwrap();
    }
    let mut browser = Browser::new(temp.path()).unwrap();
    for key in "pGp".chars() {
        browser.handle(Key::Char(key), 2);
    }
    for (keys, title, action) in [
        ("", "Folder help", "Refresh listing"),
        ("Pj", "Pins help", "Unpin selected file"),
    ] {
        for key in keys.chars() {
            browser.handle(Key::Char(key), 2);
        }
        let prior = browser.frame(80, 4);
        assert!(prior.contains("? help"));
        browser.handle(Key::Char('?'), 2);
        let full = browser.frame(64, 25);
        assert!(full.contains(title) && full.contains(action));
        assert_eq!(full.contains("Refresh listing"), keys.is_empty());
        for width in [1, 4, 12, 19] {
            browser.frame(width, 3);
            browser.handle(Key::End, 1);
            browser.frame(width, 1);
            browser.handle(Key::Home, 1);
        }
        for key in "pPrj/".chars() {
            assert!(matches!(browser.handle(Key::Char(key), 2), Action::Stay));
        }
        browser.handle(Key::Escape, 2);
        assert_eq!(browser.frame(80, 4), prior);
        browser.handle(Key::Char('/'), 2);
        browser.handle(Key::Char('?'), 2);
        assert!(browser.frame(80, 4).contains("/?▏"));
        browser.handle(Key::Escape, 2);
        assert_eq!(browser.frame(80, 4), prior);
    }
    browser.handle(Key::Char('?'), 2);
    assert!(matches!(browser.handle(Key::Char('q'), 2), Action::Stay));
    assert!(!browser.pins.visible && !browser.help.open);
    browser.handle(Key::Char('?'), 2);
    assert!(matches!(browser.handle(Key::Quit, 2), Action::Quit));
}
