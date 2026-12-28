use super::*;

fn choose(view: &mut Viewer, filter: &str) {
    view.handle(Key::Palette, 5);
    press(view, filter);
    view.handle(Key::Enter, 5);
    assert!(view.palette.is_none(), "{filter}");
}

#[test]
fn palette_only_offers_current_reader_actions() {
    let mut plain = monochrome("data.txt", "text\nmore");
    plain.handle(Key::Palette, 5);
    let frame = plain.frame("data.txt", 100, 40);
    assert!(frame.contains("Go to line") && frame.contains("Search text"));
    for absent in [
        "Outline",
        "Function context",
        "Next match",
        "Call paths",
        "Go back",
        "First row",
        "Find in Files",
    ] {
        assert!(!frame.contains(absent));
    }
    plain.handle(Key::Escape, 5);
    choose(&mut plain, "line");
    plain.handle(Key::Palette, 5);
    assert!(plain.line_prompt.is_some() && plain.palette.is_none());

    let mut view = monochrome("demo.ts", SESSION);
    choose(&mut view, "OuTLiNe");
    assert_eq!(view.reading.as_ref().unwrap().level, 1);
    choose(&mut view, "next symbol");
    assert_eq!(view.row, 5);
    for filter in ["context", "insights", "paths", "callers"] {
        choose(&mut view, filter);
        assert!(view.callers.is_some());
        view.handle(Key::Escape, 4);
    }
    choose(&mut view, "file symbols");
    assert!(view.picker.is_some());
    view.handle(Key::Escape, 4);
    choose(&mut view, "isolate");
    view.handle(Key::Palette, 4);
    let frame = view.frame("demo.ts", 80, 40);
    assert!(frame.contains("Leave isolated") && !frame.contains("Go to line"));
    view.handle(Key::Escape, 4);
    choose(&mut view, "leave");
    choose(&mut view, "help");
    assert!(view.help.open);
}

#[test]
fn palette_keeps_prompts_literal_and_cancel_restores_focus() {
    let mut view = monochrome("demo.ts", SESSION);
    press(&mut view, "4fd");
    search(&mut view, "session.expiresAt");
    let prior = view.frame("demo.ts", 60, 6);
    let depth = view.back.len();
    view.handle(Key::Palette, 4);
    assert!(!view.wants_reload(&Key::Char('r')));
    press(&mut view, "qQ?r/\u{202e}e\u{301}");
    view.handle(Key::Backspace, 4);
    let frame = view.frame("demo.ts", 50, 5);
    assert!(frame.contains("qQ?r/\\u{202e}▏") && frame.contains("No matches"));
    press(&mut view, &"x".repeat(300));
    let frame = view.frame("demo.ts", 400, 4);
    assert!(!frame.contains(&"x".repeat(257)));
    view.handle(Key::Enter, 4);
    assert!(view.palette.is_some());
    assert!(view.frame("demo.ts", 1, 1).contains('▏'));
    view.handle(Key::Escape, 4);
    assert_eq!(view.frame("demo.ts", 60, 6), prior);
    assert_eq!(view.back.len(), depth);
    choose(&mut view, "search");
    view.handle(Key::Palette, 4);
    assert!(view.palette.is_none() && view.draft.is_some());
}
