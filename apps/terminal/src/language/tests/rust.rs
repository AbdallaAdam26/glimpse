use super::*;

#[test]
fn free_functions_and_impl_methods_have_exact_ranges_and_no_call_targets() {
    let text = include_str!("../../../tests/fixtures/reader.rs").replace('\n', "\r\n");
    let index = parse("reader.rs", &text).unwrap();
    assert!(index.calls.is_empty());
    let symbols = &index.symbols;
    assert_eq!(symbols.len(), 2);
    assert_eq!(
        (symbols[0].name, symbols[0].line, symbols[0].end_line),
        ("twice", 1, 3)
    );
    let method = &symbols[1];
    assert_eq!((method.name, method.line, method.end_line), ("café", 8, 13));
    assert_eq!(method.signature, "pub fn café(&self) -> usize");
    assert_eq!(method.preview(3).collect::<Vec<_>>(), [9, 10, 12]);
}

#[test]
fn module_and_impl_items_exclude_nested_functions_traits_and_macros() {
    let text = r#"mod inner {
    #[inline]
    pub async fn load<T>(
        value: T,
    ) -> T where T: Copy {
        fn local() {}
        value
    }
    trait Work { fn run(&self) {} }
    impl Work for Unit {
        fn run(&self) {}
    }
    impl Unit {
        fn new() -> Self { Unit }
        fn run(&self) {}
    }
    generate! { fn fake() {} }
}"#;
    let index = parse("lib.rs", text).unwrap();
    let entries: Vec<_> = index
        .symbols
        .iter()
        .map(|s| (s.name, s.line, s.end_line))
        .collect();
    assert_eq!(
        entries,
        [
            ("load", 3, 8),
            ("run", 11, 11),
            ("new", 14, 14),
            ("run", 15, 15)
        ]
    );
    assert_eq!(
        index.symbols[0].signature,
        "pub async fn load<T>( value: T, ) -> T where T: Copy"
    );
}

#[test]
fn rust_colors_follow_official_query_and_no_color() {
    let text = "fn main() { let n: usize = 42; let s = \"中🦀\"; } // café";
    let now = Instant::now();
    let result = analyze_with_clock("main.rs", text, true, &|| now).unwrap();
    for (token, tone) in [
        ("fn", Tone::Keyword),
        ("usize", Tone::Type),
        ("42", Tone::Literal),
        ("\"中🦀\"", Tone::Literal),
        ("// café", Tone::Comment),
    ] {
        assert!(
            result
                .spans
                .iter()
                .any(|s| s.tone == tone && &text[s.start..s.end] == token),
            "{token}: {:?}",
            result.spans
        );
    }
    assert!(analyze("main.rs", text, false).unwrap().spans.is_empty());
}

#[test]
fn malformed_overlapping_deep_and_excessive_rust_fall_back() {
    assert!(analyze("bad.rs", "fn good() {}\nimpl A { fn bad(&self {", true).is_none());
    assert!(parse("same.rs", "fn a() {} fn b() {}").is_none());
    let deep = format!("fn main() {{ {}0{} }}", "(".repeat(120), ")".repeat(120));
    assert!(parse("deep.rs", &deep).is_none());
    assert!(parse("many.rs", &"fn a() {}\n".repeat(1025)).is_none());
}

mod calls;
