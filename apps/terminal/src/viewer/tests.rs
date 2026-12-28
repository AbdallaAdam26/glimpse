use super::*;

fn monochrome<'a>(path: &str, text: &'a str) -> Viewer<'a> {
    Viewer::new(path, text, false, 3)
}

fn search(view: &mut Viewer, term: &str) {
    view.handle(Key::Char('/'), 4);
    for ch in term.chars() {
        view.handle(Key::Char(ch), 4);
    }
    view.handle(Key::Enter, 4);
}

#[test]
fn short_viewport_reveals_far_matches_and_recovers_after_resizing() {
    let mut view = monochrome("demo", "zero\n01234567890123456789hit\nend");
    view.frame("demo", 10, 3);
    search(&mut view, "hit");
    assert!(view.frame("demo", 10, 3).contains("hit"));
    assert_eq!(view.row, 1);
    assert!(
        view.frame("demo", 60, 8)
            .contains("01234567890123456789hit")
    );
    view.handle(Key::Escape, 1);
    assert!(view.frame("demo", 60, 8).contains("zero"));
    assert_eq!(view.top, 0);
    view.frame("demo", 1, 1);
    assert_eq!(view.row, 1);
}

#[test]
fn search_wraps_in_both_directions_and_does_not_change_on_cancel() {
    let mut view = monochrome("demo", "🦀\nother\r\n🦀\n");
    search(&mut view, "🦀");
    assert_eq!(view.row, 0);
    view.handle(Key::Char('N'), 3);
    assert_eq!(view.row, 2);
    view.handle(Key::Char('/'), 3);
    view.handle(Key::Char('q'), 3);
    view.handle(Key::Escape, 3);
    view.handle(Key::Char('n'), 3);
    assert_eq!(view.row, 0);
    search(&mut view, "missing");
    assert!(view.frame("demo", 60, 8).contains("No match"));
}

#[test]
fn empty_document_and_grapheme_backspace_are_safe() {
    let mut view = monochrome("demo", "");
    view.handle(Key::End, 2);
    for c in "/e\u{301}".chars() {
        view.handle(Key::Char(c), 2);
    }
    view.handle(Key::Backspace, 2);
    assert_eq!(view.draft.as_deref(), Some(""));
    assert!(!view.handle(Key::Quit, 2));
}

const SESSION: &str = include_str!("../../../../tests/fixtures/reader/session.ts");

fn press(view: &mut Viewer, keys: &str) {
    for ch in keys.chars() {
        assert!(view.handle(Key::Char(ch), 8));
    }
}

#[test]
fn density_keeps_source_coordinates_and_reveals_return_sites() {
    let mut view = monochrome("session.ts", SESSION);
    let preview = view.frame("session.ts", 140, 24);
    assert!(preview.contains("3 Preview") && preview.contains("return validateSession"));
    assert!(!preview.contains("const expiry ="));
    press(&mut view, "1");
    let outline = view.frame("session.ts", 100, 12);
    assert_eq!(view.visible_count(), 3);
    assert!(outline.contains("validateSession  L6–13"));
    assert!(!outline.contains("cookie"));
    press(&mut view, "]");
    assert_eq!(view.row, 5);
    press(&mut view, "[2");
    let signatures = view.frame("session.ts", 140, 12);
    assert!(signatures.contains("export function requireAuth(cookie:"));
    assert!(!signatures.contains("return validateSession"));
    press(&mut view, "d");
    assert_eq!(view.row, 5);
    press(&mut view, "d");
    assert_eq!(view.row, 14);
    press(&mut view, "31u");
    assert_eq!(view.row, 6);
    assert_eq!(
        view.hit,
        Some(("  const session = ".len(), "readCache".len()))
    );
    assert!(
        view.frame("session.ts", 100, 12)
            .contains("const session = readCache")
    );
    press(&mut view, "u");
    assert_eq!(view.row, 2);
    assert_eq!(view.hit, Some(("  return ".len(), "validateSession".len())));
    assert!(
        view.frame("session.ts", 100, 12)
            .contains("return validateSession")
    );
    press(&mut view, "24");
    assert_eq!(view.row, 2);
    assert_eq!(view.visible_count(), 19);
    assert!(view.frame("session.ts", 140, 24).contains("const expiry ="));
}

#[test]
fn hidden_search_uses_physical_lines_and_jump_rejects_ambiguous_sites() {
    let mut view = monochrome("session.ts", SESSION);
    press(&mut view, "1");
    search(&mut view, "const expiry");
    assert_eq!(view.row, 9);
    assert!(
        view.frame("session.ts", 80, 8)
            .contains("const expiry = session.expiresAt")
    );
    press(&mut view, "34");
    assert_eq!(view.row, 9);
    press(&mut view, "1]");
    assert_eq!(view.row, 14);
    press(&mut view, "d");
    assert_eq!(view.row, 14);
    assert!(view.frame("session.ts", 80, 8).contains("No unique local"));
    let mut view = monochrome("a.js", "function a(){ b(); b() }\nfunction b() {}");
    press(&mut view, "d");
    assert!(view.back.is_empty());
}

#[test]
fn masked_text_and_untrusted_signatures_never_emit_terminal_commands() {
    let text = "export function show(value = '\x1b]52;bad\x07') {\n return value\n}";
    let mut view = monochrome("demo.js", text);
    assert!(view.reading.is_some());
    for mode in "1234".chars() {
        view.handle(Key::Char(mode), 4);
        let screen = view.frame("\x1b[31mfilename", 100, 8);
        assert!(
            !screen.contains("\x1b]52") && !screen.contains("\x1b[31m") && !screen.contains('\x07')
        );
    }
}

#[test]
fn back_reveals_the_full_call_across_a_wide_prefix_in_a_narrow_terminal() {
    let mut view = monochrome(
        "site.ts",
        "function first() {\n  const 値 = '🦀'; return destination()\n}\nfunction destination() {}",
    );
    press(&mut view, "1du");
    assert_eq!(view.row, 1);
    assert!(view.frame("site.ts", 16, 5).contains("destination"));
}

#[test]
fn outline_actions_follow_visible_heading_instead_of_hidden_global_call() {
    let mut view = monochrome(
        "demo.js",
        "other()\nfunction first() { return second() }\nfunction second() {}\nfunction other() {}",
    );
    press(&mut view, "1d");
    assert_eq!(view.row, 2);
    press(&mut view, "u4");
    assert_eq!(view.row, 1);
}

mod folds;
mod forward;
mod help;
mod highlight;

mod callers;
mod context;
mod insights;
mod isolation;
mod line_prompt;
mod palette;
mod paths;
mod picker;
mod preview;
mod reload;
