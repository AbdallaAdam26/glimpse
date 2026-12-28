use super::*;

fn go(view: &mut Viewer, input: &str) {
    press(view, ":");
    press(view, input);
    assert!(view.handle(Key::Enter, 4));
}

#[test]
fn jumps_use_physical_lines_and_reveal_only_target_folds() {
    for level in ["1", "2", "3", "4"] {
        let mut view = Viewer::new("session.ts", SESSION);
        press(&mut view, "4f]f]fg");
        press(&mut view, level);
        go(&mut view, "10");
        assert_eq!(view.row, 9);
        let frame = view.frame("session.ts", 100, 24);
        assert!(frame.contains("const expiry = session.expiresAt"));
        assert!(frame.contains("▸ L1–4") && frame.contains("▸ L15–19"));
        assert!(!frame.contains("▸ L6–13"));
        press(&mut view, "u");
        assert_eq!(view.row, 0);
        assert!(view.frame("session.ts", 100, 24).contains("▸ L1–4"));
    }
}

#[test]
fn line_jumps_share_history_with_definitions_and_reveal_raw_headings_and_gaps() {
    let mut view = Viewer::new("session.ts", SESSION);
    press(&mut view, "1d");
    go(&mut view, "5");
    assert_eq!(view.row, 4);
    assert!(view.frame("session.ts", 90, 8).contains("\x1b[7m  5 │"));
    go(&mut view, "15");
    assert!(
        view.frame("session.ts", 90, 8)
            .contains("function readCache(")
    );
    press(&mut view, "2u");
    assert_eq!(view.row, 4);
    press(&mut view, "u");
    assert_eq!(view.row, 5);
    press(&mut view, "u");
    assert_eq!(view.row, 2);
    assert!(view.back.is_empty());
}

#[test]
fn invalid_input_and_escape_preserve_search_and_never_run_shortcuts() {
    let mut view = Viewer::new("sample", "first\r\nsecond\r\n01234567890123456789hit\r\n");
    search(&mut view, "hit");
    let before = view.frame("sample", 12, 3);
    for input in [
        "",
        "0",
        "4",
        "000000001",
        "1q",
        "-1",
        "1:2",
        "２",
        "1u",
        "!",
    ] {
        go(&mut view, input);
        assert!(view.line_prompt.is_some());
        assert!(view.frame("sample", 80, 3).contains('!'));
        view.handle(Key::Escape, 1);
        assert_eq!(view.frame("sample", 12, 3), before);
        assert!(view.back.is_empty());
    }
    press(&mut view, ":9");
    view.handle(Key::Enter, 1);
    view.handle(Key::Backspace, 1);
    press(&mut view, "01");
    view.handle(Key::Enter, 1);
    assert_eq!((view.row, view.left), (0, 0));
    view.handle(Key::Backspace, 1);
    assert_eq!(view.frame("sample", 12, 3), before);
    assert_eq!(view.query, "hit");
}

#[test]
fn narrow_prompt_is_bounded_and_editable_in_unstructured_files() {
    let mut view = Viewer::new("plain", "a\nb\nc");
    press(&mut view, ":00000002");
    assert!(view.frame("plain", 3, 1).contains("02▏"));
    assert!(view.frame("plain", 1, 1).contains("\x1b[7m2\x1b[0m"));
    press(&mut view, &"9".repeat(5000));
    assert!(view.frame("plain", 1, 1).contains('!'));
    view.handle(Key::Backspace, 1);
    view.handle(Key::Enter, 1);
    assert_eq!(view.row, 1);
    assert!(view.frame("plain", 1, 1).contains('b'));
    press(&mut view, "u");
    assert_eq!(view.row, 0);
    press(&mut view, ":");
    assert!(!view.handle(Key::Quit, 1));
}

#[test]
fn unstructured_history_is_bounded_and_restores_pan() {
    let mut view = Viewer::new("file.txt", "0123456789\nend");
    press(&mut view, "l");
    go(&mut view, "2");
    press(&mut view, "u");
    assert_eq!((view.row, view.left), (0, 8));
    for _ in 0..35 {
        go(&mut view, "2");
        go(&mut view, "1");
    }
    assert_eq!(view.back.len(), 64);
}
