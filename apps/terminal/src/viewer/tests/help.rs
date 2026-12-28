use super::*;

#[test]
fn help_scrolls_independently_and_restores_search_folds_and_jumps() {
    let mut view = monochrome("session.ts", SESSION);
    press(&mut view, "4fd");
    search(&mut view, "session.expiresAt");
    let before = view.frame("session.ts", 32, 5);
    let depth = view.back.len();
    press(&mut view, "?");
    assert!(!view.wants_reload(&Key::Char('r')));
    let first = view.frame("session.ts", 62, 8);
    assert!(first.contains("Reader help") && first.contains("Find and jump"));
    view.handle(Key::PageDown, 6);
    assert!(view.frame("session.ts", 62, 8).contains("Fold or unfold"));
    view.handle(Key::PageUp, 6);
    assert_eq!(view.frame("session.ts", 62, 8), first);
    press(&mut view, "rf1u/IG");
    assert!(view.frame("session.ts", 62, 8).contains("Ctrl-D"));
    view.handle(Key::Escape, 3);
    assert_eq!(view.frame("session.ts", 32, 5), before);
    assert_eq!(view.back.len(), depth);
    assert!(view.wants_reload(&Key::Char('r')));
}

#[test]
fn help_matches_source_and_call_list_and_respects_quit() {
    let mut plain = monochrome("a.txt", "hello");
    plain.from_folder = true;
    press(&mut plain, "?");
    let help = plain.frame("a.txt", 70, 40);
    assert!(help.contains("Back to folder") && !help.contains("Functions"));
    assert!(!plain.handle(Key::Char('q'), 5));
    let mut view = monochrome("session.ts", SESSION);
    press(&mut view, "]ij");
    let prior = view.frame("session.ts", 80, 6);
    press(&mut view, "?");
    assert!(view.frame("session.ts", 80, 6).contains("Context help"));
    press(&mut view, "k?");
    assert_eq!(view.frame("session.ts", 80, 6), prior);
    press(&mut view, "?");
    assert!(!view.handle(Key::Char('Q'), 5));
}

#[test]
fn question_mark_is_prompt_input() {
    let mut view = monochrome("session.ts", SESSION);
    for key in ['/', '@', ':'] {
        view.handle(Key::Char(key), 5);
        press(&mut view, "?");
        assert!(!view.help.open);
        if key != ':' {
            assert!(view.frame("session.ts", 50, 6).contains("?▏"));
        }
        view.handle(Key::Escape, 5);
    }
}
