use super::*;

#[test]
fn two_hops_follow_verified_links_only_and_leave_context_unchanged() {
    let mut view = monochrome("session.ts", SESSION);
    press(&mut view, "1i");
    let context = view.frame("session.ts", 100, 8);
    press(&mut view, "it");
    let paths = view.frame("session.ts", 100, 8);
    assert!(paths.contains("Call paths · requireAuth L1 · 2 hops"));
    assert!(paths.contains("└─ L3:10  validateSession"));
    assert!(paths.contains("   └─ L7:19  readCache"));
    assert!(paths.contains("1/2   Enter") && !paths.contains("Partial"));
    press(&mut view, "j?");
    assert!(view.frame("session.ts", 70, 6).contains("Call paths help"));
    press(&mut view, "?");
    assert!(view.frame("session.ts", 17, 1).contains("L7:19"));
    view.handle(Key::Enter, 3);
    assert_eq!((view.row, view.hit), (6, Some((18, 9))));
    press(&mut view, "ui");
    assert_eq!(view.frame("session.ts", 100, 8), context);
}

#[test]
fn cycles_shared_targets_and_depth_are_distinct() {
    let text = "function root(){ a(); b(); root() }\nfunction a(){ leaf(); root() }\nfunction b(){ leaf(); b() }\nfunction leaf(){ deeper() }\nfunction deeper(){}";
    let mut view = monochrome("demo.js", text);
    press(&mut view, "t");
    let frame = view.frame("demo.js", 100, 12);
    assert!(frame.contains("1/7   Enter"), "{frame}");
    assert_eq!(frame.matches("cycle ").count(), 3);
    assert_eq!(frame.matches("shared ").count(), 1);
    assert!(frame.contains("shared L3:15  leaf"));
    assert!(!frame.contains("deeper") && !frame.contains("Truncated"));
}

#[test]
fn python_same_line_calls_jump_by_column_and_cancel_preserves_search() {
    let text =
        "def root(): return step()\r\ndef step():\r\n    '中'; leaf(); leaf()\r\ndef leaf(): pass";
    let mut view = monochrome("demo.py", text);
    press(&mut view, "1");
    search(&mut view, "return");
    let before = view.frame("demo.py", 70, 6);
    press(&mut view, "tG");
    let frame = view.frame("demo.py", 90, 6);
    assert!(
        frame.contains("3/3   Enter") && frame.contains("shared L3:18  leaf"),
        "{frame}"
    );
    view.handle(Key::Escape, 2);
    assert_eq!(view.frame("demo.py", 70, 6), before);
    press(&mut view, "tG");
    view.handle(Key::Enter, 2);
    assert_eq!((view.row, view.hit), (2, Some((18, 4))));
    press(&mut view, "u");
    assert_eq!(view.frame("demo.py", 70, 6), before);
}

#[test]
fn rust_paths_show_partial_and_never_guess_or_execute_terminal_escapes() {
    let text = "fn first(){ second(); }\nfn second(){ other(); last(); /* \x1b]52;bad\x07 */ }\nfn last(){}";
    let mut view = monochrome("demo.rs", text);
    press(&mut view, "t");
    let frame = view.frame("demo.rs", 110, 6);
    assert!(frame.contains("Partial") && frame.contains("1/2   Enter"));
    assert!(
        frame.contains("L2:23  last") && frame.contains("\\x1b]52;bad\\x07"),
        "{frame}"
    );
    assert!(!frame.contains("\x1b]52"));
    for (path, text) in [
        ("demo.rs", "use other::*;\nfn root(){ f(); }\nfn f(){}"),
        (
            "demo.ts",
            "function root(){ f() }\nfunction f(){}\nfunction f(){}",
        ),
        ("demo.py", "def root(f): f()\ndef f(): pass"),
    ] {
        let mut view = monochrome(path, text);
        press(&mut view, "1t");
        view.handle(Key::Enter, 3);
        let frame = view.frame(path, 80, 5);
        assert!(
            frame.contains("Partial") && frame.contains("No resolved outgoing calls"),
            "{frame}"
        );
        assert!(view.back.is_empty());
    }
}

#[test]
fn limits_include_root_prioritize_direct_sites_and_mark_only_overflow() {
    for count in [7, 8] {
        let calls = (0..count).map(|i| format!("f{i}();")).collect::<String>();
        let defs = (0..count)
            .map(|i| format!("function f{i}(){{}}\n"))
            .collect::<String>();
        let text = format!("function root(){{{calls}}}\n{defs}");
        let mut view = monochrome("test.js", &text);
        press(&mut view, "t");
        let frame = view.frame("test.js", 90, 14);
        assert!(frame.contains("1/7   Enter"));
        assert_eq!(frame.contains("Truncated"), count == 8);
        assert!(!frame.contains("  f7  │"));
    }
    for count in [12, 13] {
        let text = format!(
            "def root():\n{}def step(): pass",
            "    step()\n".repeat(count)
        );
        let mut view = monochrome("test.py", &text);
        press(&mut view, "tG");
        let frame = view.frame("test.py", 70, 6);
        assert!(frame.contains("12/12   Enter"));
        assert_eq!(frame.contains("Truncated"), count == 13);
        view.handle(Key::Enter, 4);
        assert_eq!(view.row, 12);
    }
}

#[test]
fn cycle_across_three_direct_children_marks_the_closing_link() {
    let text = "fn root(){ a(); b(); c(); }\nfn a(){ b(); }\nfn b(){ c(); }\nfn c(){ a(); }";
    let mut view = monochrome("ring.rs", text);
    press(&mut view, "t");
    let frame = view.frame("ring.rs", 80, 10);
    assert!(frame.contains("cycle L4:9  a"), "{frame}");
    assert_eq!(frame.matches("shared ").count(), 2);
}
