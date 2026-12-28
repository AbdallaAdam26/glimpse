use super::*;

#[test]
fn isolation_shows_absolute_source_and_bounds_navigation_and_search() {
    let mut view = monochrome("session.ts", SESSION);
    press(&mut view, "1]z");
    let frame = view.frame("session.ts", 120, 30);
    assert!(frame.contains("Isolated L6–13") && frame.contains("z/Esc back"));
    assert!(frame.contains("  6 │function validateSession"));
    assert!(frame.contains(" 10 │  const expiry") && frame.contains(" 13 │}"));
    assert!(!frame.contains("requireAuth") && !frame.contains("JSON.parse"));
    assert_eq!(view.visible_count(), 8);
    press(&mut view, "Gjj ");
    assert_eq!(view.row, 12);
    press(&mut view, "gkkb");
    assert_eq!(view.row, 5);
    search(&mut view, "return");
    assert_eq!(view.row, 7);
    press(&mut view, "N");
    assert_eq!(view.row, 11);
    press(&mut view, "n");
    assert_eq!(view.row, 7);
    search(&mut view, "JSON.parse");
    assert!(view.missing);
    assert_eq!(view.row, 7);
    assert!(!view.wants_reload(&Key::Char('r')));
    press(&mut view, "@ci:du[]1234fr");
    view.handle(Key::Backspace, 2);
    assert_eq!(view.row, 7);
    assert!(view.picker.is_none() && view.callers.is_none() && view.line_prompt.is_none());
    assert!(view.isolation.is_some());
    view.handle(Key::Escape, 2);
    assert_eq!(view.row, 5);
    assert_eq!(view.reading.as_ref().unwrap().level, 1);
}

#[test]
fn return_keeps_folds_search_pan_viewport_and_back_stack() {
    let mut view = monochrome("session.ts", SESSION);
    press(&mut view, "4f]f]fgd");
    search(&mut view, "session.expiresAt");
    for level in "1234".chars() {
        view.handle(Key::Char(level), 3);
        let before = view.frame("session.ts", 24, 4);
        let saved = (view.row, view.top, view.left, view.hit, view.back.len());
        press(&mut view, "z");
        assert_eq!(view.row, 9);
        assert!(view.query.is_empty());
        press(&mut view, "Ghl");
        view.frame("session.ts", 7, 2);
        press(&mut view, "/zq?");
        assert!(view.frame("session.ts", 8, 1).contains("/zq?▏"));
        view.handle(Key::Escape, 1);
        assert!(view.isolation.is_some());
        search(&mut view, "const session");
        press(&mut view, "z");
        assert_eq!(
            (view.row, view.top, view.left, view.hit, view.back.len()),
            saved
        );
        assert_eq!(view.frame("session.ts", 24, 4), before);
        let full = view.frame("session.ts", 100, 25);
        assert!(full.contains("▸ L1–4") && full.contains("▸ L15–19"));
    }
    press(&mut view, "u");
    assert_eq!(view.row, 2);
}

#[test]
fn folded_methods_single_line_functions_controls_and_quit() {
    let text = "struct X;\nimpl X {\n fn café(&self) { /* \x1b]52;test\x07 */ }\n}\n";
    let mut view = monochrome("x.rs", text);
    press(&mut view, "4z");
    assert!(view.frame("x.rs", 70, 6).contains("No function"));
    press(&mut view, "]f");
    let before = view.frame("x.rs", 70, 6);
    assert!(before.contains("▸ L3–3"));
    press(&mut view, "zG");
    for width in [1, 3, 8, 70] {
        let frame = view.frame("x.rs", width, 9);
        assert_eq!(view.row, 2);
        assert!(!frame.contains("struct X") && !frame.contains("impl X"));
        assert!(!frame.contains("\x1b]52") && !frame.contains('\x07'));
        if width == 70 {
            assert!(frame.contains("café") && frame.contains("\\x1b]52;test\\x07"));
        }
    }
    press(&mut view, "?");
    let help = view.frame("x.rs", 70, 32);
    assert!(help.contains("Isolation help") && !help.contains("Reload"));
    view.handle(Key::Escape, 3);
    press(&mut view, "z");
    assert_eq!(view.frame("x.rs", 70, 6), before);
    for key in [Key::Char('q'), Key::Char('Q'), Key::Quit] {
        let mut nested = monochrome("x.rs", text);
        nested.from_folder = true;
        press(&mut nested, "]z");
        assert!(!nested.handle(key, 2));
    }
    let mut plain = monochrome("x.txt", text);
    press(&mut plain, "z");
    assert!(plain.frame("x.txt", 70, 4).contains("No indexed functions"));
}

mod boundaries;
