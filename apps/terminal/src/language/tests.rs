use super::*;
use serde_json::{Value, json};

fn parse<'a>(path: &str, text: &'a str) -> Option<Structure<'a>> {
    analyze(path, text, false)?.structure
}

#[test]
fn shared_fixture_matches_all_ranges_and_calls() {
    let text = include_str!("../../../../tests/fixtures/reader/session.ts");
    let expected: Value = serde_json::from_str(include_str!(
        "../../../../tests/fixtures/reader/expected.json"
    ))
    .unwrap();
    let structure = parse(expected["file"].as_str().unwrap(), text).unwrap();
    let symbols: Vec<_> = structure
        .symbols
        .iter()
        .map(|s| json!({"name":s.name,"kind":"function","line":s.line,"endLine":s.end_line}))
        .collect();
    assert_eq!(json!(symbols), expected["symbols"]);
    let calls: Vec<_> = structure
        .calls
        .iter()
        .map(|call| {
            let owner = structure
                .symbols
                .iter()
                .find(|s| Some(s.line) == call.caller)
                .unwrap();
            let mut row = json!({"caller":owner.name,"callee":call.name,"line":call.line});
            if let Some(line) = call.target {
                row["targetLine"] = json!(line);
            }
            assert!(text.lines().nth(call.line - 1).unwrap()[call.column..].starts_with(call.name));
            row
        })
        .collect();
    assert_eq!(json!(calls), expected["calls"]);
}

#[test]
fn uses_real_grammars_for_exports_arrows_and_jsx() {
    for ext in ["js", "jsx", "mjs", "cjs", "ts", "tsx", "mts", "cts"] {
        let body = if matches!(ext, "tsx" | "jsx") {
            "<p>{next()}</p>"
        } else {
            "next()"
        };
        let source = format!(
            "// function fake() {{}}\r\nexport const render = () => {body};\r\nfunction next() {{ return 'fake()' }}"
        );
        let index = parse(&format!("file.{ext}"), &source).unwrap();
        assert_eq!(index.symbols.len(), 2);
        assert_eq!(index.symbols[0].name, "render");
        assert_eq!(index.calls.len(), 1);
        assert_eq!(index.calls[0].target, Some(3));
    }
}

#[test]
fn avoids_shadowing_reassignment_and_dynamic_resolution() {
    for source in [
        "function caller(target) { return target() }",
        "function caller() { const {target} = obj; return target() }",
        "function caller() { function target() {} return target() }",
        "function caller() { target = other; return target() }",
        "function caller() { return obj.target() }",
        "function caller() { with(obj) { target() } }",
        "function caller() { target() }\nfunction target() {}",
    ] {
        let text = format!("function target() {{}}\n{source}");
        let structure = parse("x.js", &text).unwrap();
        assert!(!structure.calls.is_empty());
        assert!(
            structure.calls.iter().all(|c| c.target.is_none()),
            "{source}"
        );
    }
}

#[test]
fn falls_back_on_errors_unsupported_ambiguous_ranges_and_limits() {
    let valid = "function a() {}";
    assert!(parse("a.txt", valid).is_none());
    for input in [
        "function broken( {",
        "function a() {} function b() {}",
        "const n = 5",
    ] {
        assert!(parse("a.js", input).is_none());
    }
    assert!(parse("a.ts", &format!("{valid}{}", " ".repeat(MAX_BYTES))).is_none());
    let deep = format!(
        "function a() {{ return {}0{} }}",
        "(".repeat(130),
        ")".repeat(130)
    );
    assert!(parse("a.js", &deep).is_none());
}

mod budgets;
mod python;
mod rust;

#[test]
fn highlights_use_grammar_captures_even_without_symbols() {
    for (path, text, keyword) in [
        ("a.js", "const x = 'ok'; // end", "const"),
        ("a.ts", "const x: string = 'ok'; // end", "const"),
        ("a.tsx", "const x = <p title='ok'/>; // end", "const"),
        ("a.py", "if 'ok': pass # end", "if"),
    ] {
        let start = Instant::now();
        let result = analyze_with_clock(path, text, true, &|| start).unwrap();
        let has = |tone, token: &str| {
            result
                .spans
                .iter()
                .any(|s| s.tone == tone && &text[s.start..s.end] == token)
        };
        assert!(has(Tone::Keyword, keyword), "{path}: {:?}", result.spans);
        assert!(has(Tone::Literal, "'ok'"), "{path}");
        assert!(result.spans.iter().any(|s| s.tone == Tone::Comment));
        if path == "a.ts" {
            assert!(has(Tone::Type, "string"));
        }
        assert!(
            analyze_with_clock(path, text, false, &|| start)
                .unwrap()
                .spans
                .is_empty()
        );
    }
}

#[test]
fn dense_input_drops_highlighting_without_partial_spans() {
    let text = format!("const x = [{}];", "1,".repeat(8500));
    let start = Instant::now();
    let result = analyze_with_clock("dense.js", &text, true, &|| start).unwrap();
    assert!(result.spans.is_empty());
}
