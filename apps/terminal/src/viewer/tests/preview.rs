use super::*;

fn rows(view: &Viewer) -> Vec<usize> {
    view.reading
        .as_ref()
        .unwrap()
        .rows
        .iter()
        .map(|row| row.source + 1)
        .collect()
}

const BODY: &str = "function read() {\n  a();\n  b();\n  c();\n  d();\n  e();\n  return true;\n}";

#[test]
fn representative_lines_are_bounded_across_languages() {
    for (path, text) in [
        ("read.ts", BODY.to_owned()),
        ("read.js", BODY.to_owned()),
        (
            "read.rs",
            BODY.replace("function read()", "fn read() -> bool"),
        ),
        (
            "read.py",
            "def read():\n  a()\n  b()\n  c()\n  d()\n  e()\n  return True".to_owned(),
        ),
    ] {
        let mut view = monochrome(path, &text);
        assert_eq!(rows(&view), [1, 2, 3, 7]);
        press(&mut view, "-");
        assert_eq!(rows(&view), [1, 2, 7]);
        press(&mut view, "--");
        assert_eq!(rows(&view), [1, 2]);
        press(&mut view, "+=+");
        assert_eq!(rows(&view), [1, 2, 3, 4, 7]);
        press(&mut view, "++");
        assert_eq!(rows(&view), [1, 2, 3, 4, 5, 7]);
        press(&mut view, "1-2-4-3");
        assert_eq!(rows(&view), [1, 2, 3, 4, 5, 7]);
    }
}

#[test]
fn shared_statement_lines_keep_original_preview_at_three() {
    let mut view = monochrome(
        "demo.js",
        "function f() {\n a(); b();\n // skip\n c();\n d(); e();\n}",
    );
    assert_eq!(rows(&view), [1, 2, 5]);
    press(&mut view, "-");
    assert_eq!(rows(&view), [1, 2, 5]);
    press(&mut view, "+++");
    assert_eq!(rows(&view), [1, 2, 4, 5]);
}

#[test]
fn adjusting_preserves_manual_folds_search_and_jump_focus() {
    let mut view = monochrome("session.ts", SESSION);
    press(&mut view, "f]]ff");
    search(&mut view, "const expiry");
    let hit = view.hit.unwrap();
    press(&mut view, "--");
    assert_eq!(view.hit, Some(hit));
    assert_eq!(view.query, "const expiry");
    let frame = view.frame("session.ts", 120, 28);
    assert!(frame.contains("▸ L1–4") && frame.contains("const expiry ="));
    assert!(rows(&view).ends_with(&[15, 16, 17, 18, 19]));
    press(&mut view, ":11");
    view.handle(Key::Enter, 8);
    press(&mut view, "+-");
    assert_eq!(rows(&view)[view.position()], 11);
    press(&mut view, "u");
    assert_eq!(rows(&view)[view.position()], 10);
    assert_eq!(view.hit, Some(hit));
    press(&mut view, "/+-=");
    assert_eq!(view.draft.as_deref(), Some("+-="));
    view.handle(Key::Escape, 8);
    assert_eq!(view.preview_lines(), Some(1));
}

#[test]
fn shrinking_keeps_selected_body_line_and_ignores_isolated_controls() {
    let mut view = monochrome("demo.js", BODY);
    press(&mut view, "++jjjj----");
    assert_eq!(rows(&view), [1, 2, 5]);
    assert_eq!(view.row, 4);
    press(&mut view, "z+=z");
    assert_eq!(view.preview_lines(), Some(1));
    assert_eq!(rows(&view), [1, 2, 5]);
    press(&mut view, "?");
    assert!(view.frame("demo.js", 90, 55).contains("Preview body lines"));
}
