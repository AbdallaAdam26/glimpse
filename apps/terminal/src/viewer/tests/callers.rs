use super::*;

const SOURCE: &str = "function first() {\n  useIt(); useIt()\n}\nfunction second() {\n  return useIt()\n}\nfunction useIt() {\n  return 7\n}";

#[test]
fn callers_list_resizes_and_cancel_keeps_search_pan_and_folds() {
    let mut view = monochrome("a.ts", SOURCE);
    press(&mut view, "4f]]");
    search(&mut view, "return 7");
    let before = view.frame("a.ts", 26, 5);
    let state = (view.row, view.top, view.left, view.hit);
    press(&mut view, "c");
    let list = view.frame("a.ts", 90, 8);
    assert!(list.contains("Callers of useIt"));
    assert!(list.contains("L2:3  first") && list.contains("L2:12  first"));
    assert!(list.contains("L5:10  second"));
    view.handle(Key::End, 1);
    assert!(view.frame("a.ts", 16, 1).contains("L5:10  second"));
    view.handle(Key::PageUp, 1);
    assert!(view.frame("a.ts", 20, 3).contains("L2:12"));
    view.handle(Key::Escape, 1);
    assert_eq!(state, (view.row, view.top, view.left, view.hit));
    assert_eq!(view.frame("a.ts", 26, 5), before);
    press(&mut view, "l");
    let panned = view.frame("a.ts", 26, 5);
    press(&mut view, "cGq");
    assert_eq!(view.frame("a.ts", 26, 5), panned);
    assert!(view.back.is_empty());
}

#[test]
fn callers_jump_to_selected_occurrence_and_restore_exact_body_line() {
    let mut view = monochrome("a.js", SOURCE);
    press(&mut view, "4f]f]jcj");
    view.handle(Key::Enter, 3);
    assert_eq!(view.row, 1);
    assert_eq!(view.hit, Some((11, 5)));
    let visible = view.frame("a.js", 90, 12);
    assert!(visible.contains("useIt(); useIt()"));
    assert!(visible.contains("▸ L4–6"));
    assert!(!visible.contains("▸ L1–3"));
    press(&mut view, "1");
    view.handle(Key::Backspace, 4);
    assert_eq!(view.row, 7);
    assert!(view.frame("a.js", 90, 12).contains("return 7"));
    assert!(view.back.is_empty());
}

#[test]
fn callers_share_history_with_definition_follow_and_return() {
    let mut view = monochrome("session.ts", SESSION);
    press(&mut view, "1dc");
    assert!(
        view.frame("session.ts", 90, 7)
            .contains("L3:10  requireAuth")
    );
    view.handle(Key::Enter, 2);
    assert_eq!(view.row, 2);
    press(&mut view, "du");
    assert_eq!(view.row, 2);
    press(&mut view, "u");
    assert_eq!(view.row, 5);
    assert!(
        view.frame("session.ts", 90, 7)
            .contains("validateSession  L6–13")
    );
    press(&mut view, "u");
    assert_eq!(view.row, 2);
    assert!(view.back.is_empty());
}

#[test]
fn callers_exclude_unowned_shadowed_and_ambiguous_sites() {
    for (path, source) in [
        ("a.js", "function f() {}\nf()"),
        (
            "a.ts",
            "function f() {}\nfunction g() { const inner = () => f() }",
        ),
        (
            "a.js",
            "function f() {}\nfunction f() {}\nfunction g(){ f() }",
        ),
        ("a.py", "def f(): pass\ndef g(f): return f()"),
        ("a.py", "@replace\ndef f(): pass\ndef g(): return f()"),
        ("a.pyi", "def f(): ...\ndef g(): return f()"),
    ] {
        let mut view = monochrome(path, source);
        press(&mut view, "c");
        assert!(view.callers.is_none());
        assert!(
            view.frame(path, 90, 6)
                .contains("No resolved local callers"),
            "{source}"
        );
        assert_eq!(view.row, 0);
    }
}

#[test]
fn callers_escape_control_sequences_and_c_is_searchable() {
    let source = "function target() {}\nfunction caller() { target('\x1b]52;bad\x07\u{202e}') }";
    let mut view = monochrome("a.js", source);
    press(&mut view, "c");
    let list = view.frame("a.js", 120, 5);
    assert!(list.contains("caller") && list.contains("\\x1b]52;bad\\x07\\u{202e}"));
    assert!(!list.contains("\x1b]52") && !list.contains('\x07'));
    press(&mut view, "c");
    search(&mut view, "caller");
    assert_eq!(view.row, 1);
    assert!(view.callers.is_none());
}

#[test]
fn rust_context_callers_and_definition_share_hidden_site_history() {
    let text = "fn run() {\n    return step();\n}\nfn step() {}";
    let mut view = monochrome("demo.rs", text);
    press(&mut view, "1i");
    let frame = view.frame("demo.rs", 80, 7);
    assert!(frame.contains("out L2:12  step") && frame.contains("L2:5  return"));
    view.handle(Key::Enter, 4);
    assert_eq!((view.row, view.hit), (1, Some((11, 4))));
    press(&mut view, "d");
    assert_eq!(view.row, 3);
    press(&mut view, "c");
    assert!(view.frame("demo.rs", 80, 7).contains("L2:12  run"));
    view.handle(Key::Enter, 4);
    assert_eq!((view.row, view.hit), (1, Some((11, 4))));
    press(&mut view, "u");
    assert_eq!(view.row, 3);
    press(&mut view, "u");
    assert_eq!((view.row, view.hit), (1, Some((11, 4))));
    press(&mut view, "u");
    assert_eq!(view.row, 0);
    assert!(view.back.is_empty());
}

#[test]
fn rust_definition_rejects_multiple_sites_even_when_only_one_resolves() {
    for calls in ["step(); step()", "obj.other(); step()", "external(step())"] {
        let text = format!("fn run() {{ {calls}; }}\nfn step() {{}}");
        let mut view = monochrome("demo.rs", &text);
        press(&mut view, "d");
        assert!(
            view.frame("demo.rs", 80, 7)
                .contains("No unique local call"),
            "{calls}"
        );
        assert!(view.back.is_empty());
    }
}
