use super::*;

fn search(view: &mut Viewer, term: &str) {
    view.handle(Key::Char('/'), 4);
    for ch in term.chars() {
        view.handle(Key::Char(ch), 4);
    }
    view.handle(Key::Enter, 4);
}

#[test]
fn short_viewport_reveals_far_matches_and_recovers_after_resizing() {
    let mut view = Viewer::new("zero\n01234567890123456789hit\nend");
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
    let mut view = Viewer::new("🦀\nother\r\n🦀\n");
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
    let mut view = Viewer::new("");
    view.handle(Key::End, 2);
    for c in "/e\u{301}".chars() {
        view.handle(Key::Char(c), 2);
    }
    view.handle(Key::Backspace, 2);
    assert_eq!(view.draft.as_deref(), Some(""));
    assert!(!view.handle(Key::Quit, 2));
}
