use super::*;

#[test]
fn cached_colors_yield_to_focus_search_and_folds() {
    let text = "function demo() {\n  return 42;\n}\n// return";
    let mut view = Viewer::new("demo.js", text, true, 3);
    let spans = view.spans.as_ptr();
    press(&mut view, "4");
    let frame = view.frame("demo.js", 60, 8);
    assert!(frame.contains("\x1b[7m 1 │function demo() {\x1b[0m"));
    assert!(frame.contains("\x1b[35mreturn\x1b[39m \x1b[32m42\x1b[39m;"));
    assert!(frame.contains("\x1b[90m// return\x1b[39m"));
    press(&mut view, "f");
    let frame = view.frame("demo.js", 60, 8);
    assert!(frame.contains("▸ L1–3  demo") && !frame.contains("42"));
    search(&mut view, "return");
    let frame = view.frame("demo.js", 60, 8);
    assert!(frame.contains("\x1b[7m 2 │  return 42;\x1b[0m"));
    assert!(frame.contains("\x1b[33m 4 │// return\x1b[0m"));
    assert_eq!(view.spans.as_ptr(), spans);
}

#[test]
fn multiline_colors_clip_graphemes_and_escape_controls() {
    let text = "x = '''start\r\n中e\u{301}👩‍💻\t\x1b]52;abc\x07\u{202e}'''";
    let mut view = Viewer::new("demo.py", text, true, 3);
    let frame = view.frame("demo.py", 80, 6);
    assert!(frame.contains("\x1b[32m中e\u{301}👩‍💻    \\x1b]52;abc\\x07\\u{202e}'''\x1b[39m"));
    assert!(!frame.contains("\x1b]52"));
    view.left = 1;
    let narrow = view.frame("demo.py", 8, 6);
    assert!(narrow.contains(" 2 │ \x1b[32me\u{301}👩‍💻\x1b[39m"));
    let narrower = view.frame("demo.py", 7, 6);
    assert!(narrower.contains(" 2 │ \x1b[32me\u{301}\x1b[39m"));
}
