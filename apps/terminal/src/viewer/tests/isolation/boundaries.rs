use super::*;

#[test]
fn shared_javascript_line_excludes_neighbors_from_source_and_search() {
    let text = "const other=1; function foo(){return 3;} const unrelated=2;";
    let mut view = monochrome("shared.js", text);
    press(&mut view, "4");
    let before = view.frame("shared.js", 100, 5);
    press(&mut view, "z");
    assert_eq!(view.line(0), "function foo(){return 3;}");
    let frame = view.frame("shared.js", 100, 5);
    assert!(frame.contains(" 1 │function foo(){return 3;}"));
    assert!(!frame.contains("other") && !frame.contains("unrelated"));
    for outside in ["other", "unrelated", "} const"] {
        search(&mut view, outside);
        assert!(view.missing);
    }
    search(&mut view, "return");
    assert_eq!(view.hit, Some((15, 6)));
    assert!(view.frame("shared.js", 10, 4).contains("return"));
    view.handle(Key::Escape, 3);
    assert_eq!(view.frame("shared.js", 100, 5), before);
}

#[test]
fn inline_impl_keeps_method_only_and_preserves_real_indentation() {
    for (text, expected) in [
        ("impl X { fn read(&self) {} }", "fn read(&self) {}"),
        (
            "impl X {\r\n\t  fn read(&self) {} }",
            "\t  fn read(&self) {}",
        ),
    ] {
        let mut view = monochrome("shared.rs", text);
        press(&mut view, "1z");
        assert!(view.isolation.is_some());
        assert_eq!(view.line(view.row), expected);
        if expected.starts_with('\t') {
            search(&mut view, "  fn");
            assert!(view.missing);
            search(&mut view, "fn");
            assert_eq!(view.hit, Some((6, 2)));
        }
        search(&mut view, "impl");
        assert!(view.missing);
        search(&mut view, "{} }");
        assert!(view.missing);
    }
}

#[test]
fn clipped_unicode_header_uses_original_color_offsets_and_local_search_cells() {
    let text = "struct 中;\r\nimpl 中 { pub fn café(&self) -> usize {\r\n    42\r\n} } // outside";
    let mut view = Viewer::new("shared.rs", text, true, 3);
    press(&mut view, "]zG");
    assert_eq!(view.line(1), "pub fn café(&self) -> usize {");
    assert_eq!(view.line(2), "    42");
    assert_eq!(view.line(3), "}");
    let frame = view.frame("shared.rs", 100, 8);
    assert!(
        frame.contains(" 2 │\x1b[35mpub\x1b[39m \x1b[35mfn\x1b[39m"),
        "{frame:?}"
    );
    assert!(!frame.contains("中") && !frame.contains("outside"));
    search(&mut view, "(&self)");
    assert_eq!(view.row, 1);
    assert_eq!(view.hit, Some((11, 7)));
    assert!(view.frame("shared.rs", 11, 4).contains("(&self)"));
}
