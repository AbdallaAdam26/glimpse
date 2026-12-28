use super::*;

const PYTHON: &str =
    "def start():\n    pass\ndef café():\n    pass\n@trace\ndef café():\n    pass\n";

#[test]
fn duplicate_selection_reveals_only_the_chosen_range_and_returns() {
    let mut view = monochrome("demo.py", PYTHON);
    press(&mut view, "4]f]f1g@CAFÉ");
    let frame = view.frame("demo.py", 60, 6);
    assert!(frame.contains("L3  café") && frame.contains("L5  café"));
    assert!(!frame.contains("start"));
    view.handle(Key::Down, 4);
    view.handle(Key::Down, 4);
    assert!(view.frame("demo.py", 20, 3).contains("\x1b[7mL5  café"));
    view.handle(Key::Enter, 4);
    assert_eq!(view.row, 4);
    let frame = view.frame("demo.py", 60, 8);
    assert!(frame.contains("│@trace") && frame.contains("▸ L3–4"));
    assert!(!frame.contains("▸ L5–7"));
    press(&mut view, "u");
    assert_eq!(view.row, 0);
    assert!(view.back.is_empty());
}

#[test]
fn cancel_keeps_the_search_view_and_navigation_history() {
    let mut view = monochrome("session.ts", SESSION);
    press(&mut view, "4fd");
    search(&mut view, "session.expiresAt");
    let before = view.frame("session.ts", 20, 6);
    let depth = view.back.len();
    press(&mut view, "@qQ/:1");
    assert!(view.frame("session.ts", 20, 4).contains("No matches"));
    for key in [Key::Down, Key::Up, Key::End, Key::Enter] {
        assert!(view.handle(key, 2));
    }
    assert!(view.frame("session.ts", 20, 4).contains("@qQ/:1▏"));
    view.handle(Key::Escape, 4);
    assert_eq!(view.frame("session.ts", 20, 6), before);
    assert_eq!(view.back.len(), depth);
    assert_eq!(view.query, "session.expiresAt");
}

#[test]
fn picker_clips_escapes_and_edits_by_grapheme() {
    let mut view = monochrome("demo.py", PYTHON);
    press(&mut view, "@cae\u{301}");
    view.handle(Key::Backspace, 1);
    assert!(view.frame("demo.py", 3, 1).contains("ca▏"));
    view.handle(Key::PageDown, 1);
    assert!(view.frame("demo.py", 3, 2).contains("\x1b[7mL5"));
    view.handle(Key::Up, 1);
    assert!(view.frame("demo.py", 3, 2).contains("\x1b[7mL3"));
    press(&mut view, "\x1b]52;\x07\u{202e}");
    let frame = view.frame("demo.py", 48, 3);
    assert!(frame.contains("@ca]52;\\u{202e}▏"));
    assert!(!frame.contains("\x1b]52") && !frame.contains('\x07'));
    press(&mut view, &"x".repeat(300));
    assert!(view.frame("demo.py", 1, 1).contains('▏'));
    assert!(!view.frame("demo.py", 512, 4).contains(&"x".repeat(257)));
    assert!(!view.handle(Key::Quit, 1));
}

#[test]
fn unavailable_symbols_leave_source_and_search_usable() {
    let mut view = monochrome("demo.txt", "first\n@second");
    press(&mut view, "@");
    assert!(view.frame("demo.txt", 60, 5).contains("No symbols"));
    assert!(view.picker.is_none());
    search(&mut view, "@second");
    assert_eq!(view.row, 1);
    assert!(view.back.is_empty());
}
