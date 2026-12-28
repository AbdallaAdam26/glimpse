use super::*;

#[test]
fn context_shows_both_directions_and_jumps_through_folds() {
    let mut view = monochrome("session.ts", SESSION);
    press(&mut view, "4f]fi");
    let frame = view.frame("session.ts", 100, 6);
    assert!(frame.contains("L6–13  function validateSession(key: string"));
    assert!(frame.contains("in  L3:10  requireAuth"));
    assert!(frame.contains("out L7:19  readCache"));
    assert!(frame.contains("1/2   Enter jump"));
    view.handle(Key::Enter, 4);
    assert_eq!((view.row, view.hit), (2, Some((9, 15))));
    assert!(view.frame("session.ts", 100, 18).contains("▸ L6–13"));
    press(&mut view, "uiG");
    assert!(view.frame("session.ts", 16, 1).contains("out L7:19"));
    view.handle(Key::Enter, 1);
    assert_eq!((view.row, view.hit), (6, Some((18, 9))));
    assert!(!view.frame("session.ts", 100, 18).contains("▸ L6–13"));
    press(&mut view, "u");
    assert_eq!(view.row, 5);
    assert!(view.back.is_empty());
}

#[test]
fn context_preserves_search_and_selects_the_exact_python_call() {
    let text = "def work():\n    step(); step()\n\ndef step(): pass\n";
    let mut view = monochrome("demo.py", text);
    search(&mut view, "step()");
    let before = view.frame("demo.py", 15, 4);
    press(&mut view, "ij");
    assert!(view.frame("demo.py", 22, 2).contains("out L2:13  step"));
    view.handle(Key::Escape, 1);
    assert_eq!(view.frame("demo.py", 15, 4), before);
    assert_eq!(view.query, "step()");
    assert!(view.back.is_empty());
    press(&mut view, "ij");
    view.handle(Key::Enter, 2);
    assert_eq!(view.hit, Some((12, 4)));
    view.handle(Key::Backspace, 2);
    assert_eq!(view.hit, Some((4, 6)));
    assert_eq!(view.frame("demo.py", 15, 4), before);
}

#[test]
fn context_without_evidence_never_jumps_or_infers_targets() {
    for (path, source) in [
        ("a.js", "function a(){ obj.f(); other() }\nfunction f(){}"),
        (
            "a.ts",
            "function a(){ b() }\nfunction b(){}\nfunction b(){}",
        ),
        ("a.py", "def a(b): return b()\ndef b(): pass"),
        ("a.pyi", "def a(): ..."),
    ] {
        let mut view = monochrome(path, source);
        press(&mut view, "ijG");
        view.handle(Key::Enter, 2);
        assert!(
            view.frame(path, 60, 4).contains("No resolved local calls"),
            "{path}"
        );
        assert!(view.frame(path, 1, 1).contains('N'));
        press(&mut view, "i");
        assert!(view.callers.is_none() && view.back.is_empty());
    }
    let mut view = monochrome("demo.txt", "plain");
    press(&mut view, "i");
    assert!(
        view.frame("demo.txt", 40, 4)
            .contains("No indexed functions")
    );
}

#[test]
fn recursion_is_one_site_and_untrusted_signature_and_source_are_escaped() {
    let text = "function f(x = '\x1b]52;bad\x07') {\n  f('\u{202e}')\n}";
    let mut view = monochrome("demo.js", text);
    press(&mut view, "i");
    let frame = view.frame("demo.js", 90, 6);
    assert!(frame.contains("self L2:3  f") && frame.contains("1/1   Enter"));
    assert!(frame.contains("\\x1b]52;bad\\x07") && frame.contains("\\u{202e}"));
    assert!(!frame.contains("\x1b]52") && !frame.contains('\x07'));
}

#[test]
fn context_shortcut_stays_inside_active_prompts() {
    let mut view = monochrome("session.ts", SESSION);
    for (keys, label) in [("/i", "/i▏"), ("@i", "@i▏"), (":i", "Digits only")] {
        press(&mut view, keys);
        assert!(view.callers.is_none());
        assert!(view.frame("session.ts", 90, 8).contains(label));
        view.handle(Key::Escape, 6);
    }
    assert_eq!(view.row, 0);
}
