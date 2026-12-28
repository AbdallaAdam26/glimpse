use super::*;
use std::cell::Cell;

fn elapsed_after_start(ms: u64) -> impl Fn() -> Instant {
    let start = Instant::now();
    let started = Cell::new(false);
    move || {
        if started.replace(true) {
            start + Duration::from_millis(ms)
        } else {
            start
        }
    }
}

#[test]
fn parse_and_highlight_expire_at_their_own_limits() {
    let text = "function run() { return 42; }\n".repeat(20);
    let parse = |ms| analyze_with_clock("budget.js", &text, true, &elapsed_after_start(ms));
    let result = parse(149).unwrap();
    assert!(result.structure.is_some());
    assert!(!result.spans.is_empty());
    assert!(parse(150).is_none());

    let mut parser = Parser::new();
    parser
        .set_language(&tree_sitter_javascript::LANGUAGE.into())
        .unwrap();
    let tree = parser.parse(&text, None).unwrap();
    let root = tree.root_node();
    let query = highlight::query(root, "js").unwrap();
    let collect = |ms| highlight::collect(root, &text, query, &elapsed_after_start(ms));
    assert!(!collect(74).unwrap().is_empty());
    assert!(collect(75).is_none());
}

#[test]
fn exactly_16384_captures_keep_all_spans_and_overflow_discards_them() {
    let start = Instant::now();
    let count = |numbers, suffix: &str| {
        let text = format!("const x = [{}]{suffix}", "1,".repeat(numbers));
        let result = analyze_with_clock("dense.js", &text, true, &|| start).unwrap();
        result.spans.len()
    };
    assert_eq!(count(8189, ";"), 8190);
    assert_eq!(count(8190, ""), 0);
}
