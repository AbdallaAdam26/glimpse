use super::*;

const SAMPLE: &str = include_str!("../../../tests/fixtures/reader.py");

#[test]
fn python_ranges_cover_decorators_async_and_nested_bodies() {
    for path in ["demo.py", "demo.PYI"] {
        let text = SAMPLE.replace('\n', "\r\n");
        let structure = parse(path, &text).unwrap();
        let ranges = structure
            .symbols
            .iter()
            .map(|s| (s.name, s.line, s.end_line))
            .collect::<Vec<_>>();
        assert_eq!(
            ranges,
            [("fetch", 1, 9), ("format_label", 11, 12), ("outer", 18, 21)]
        );
        let fetch = &structure.symbols[0];
        assert_eq!(
            fetch.signature,
            "@trace(\"read\") @checked async def fetch( name: str, ) -> str:"
        );
        assert_eq!(fetch.preview(3).collect::<Vec<_>>(), [6, 7, 9]);
        assert_eq!(
            structure.symbols[2].preview(3).collect::<Vec<_>>(),
            [19, 21]
        );
        let call = structure
            .calls
            .iter()
            .find(|c| c.name == "format_label")
            .unwrap();
        assert_eq!((call.caller, call.line, call.column), (Some(1), 9, 11));
        assert_eq!(call.target, (path == "demo.py").then_some(11));
        assert!(structure.calls.iter().all(|c| c.line > 5));
    }
}

#[test]
fn python_stubs_and_decorated_classes_use_only_top_level_functions() {
    let text = "@overload\ndef decode(x: bytes) -> str: ...\n@overload\ndef decode(x: str) -> str: ...\n@tag\nclass C:\n    def method(self): ...\nasync def 読む() -> str: ...\n";
    let index = parse("a.pyi", text).unwrap();
    assert_eq!(index.symbols.len(), 3);
    assert!(index.symbols[0].preview(3).next().is_none());
    assert_eq!(
        index.symbols[0].signature,
        "@overload def decode(x: bytes) -> str:"
    );
    assert_eq!(index.symbols[2].name, "読む");
    assert_eq!(index.symbols[2].line, 8);
    assert_eq!(index.symbols[2].end_line, 8);
    assert!(index.calls.is_empty());
}

#[test]
fn python_calls_do_not_guess_through_rebindings_or_dynamic_names() {
    for source in [
        "def target(): pass\ndef use(target): return target()",
        "def target(): pass\ndef use(): return obj.target()",
        "def target(): pass\ndef target(): pass\ndef use(): return target()",
        "@wrap\ndef target(): pass\ndef use(): return target()",
        "def target(): pass\nfrom pkg import target\ndef use(): return target()",
        "def target(): pass\nfrom pkg import *\ndef use(): return target()",
        "def target(): pass\ndef use():\n    def target(): pass\n    return target()",
        "def target(): pass\ntarget = other\ndef use(): return target()",
        "def K(): pass\nK = other\ndef use(): return K()",
        "def target(): pass\nexec(code)\ndef use(): return target()",
    ] {
        let index = parse("a.py", source).unwrap();
        assert!(!index.calls.is_empty());
        assert!(
            index.calls.iter().all(|call| call.target.is_none()),
            "{source}"
        );
    }
}

#[test]
fn python_fallback_for_malformed_empty_and_over_budget_sources() {
    for text in [
        "def broken(:\n    return",
        "def missing():\n",
        "class C:\n    def method(self): pass",
        "s = 'def fake(): pass'",
        &format!("def large(): pass\n{}", " ".repeat(MAX_BYTES)),
        &format!("def deep(): return {}0{}", "(".repeat(130), ")".repeat(130)),
        &"def stub(): ...\n".repeat(1025),
        &format!("def many():\n{}", "    f()\n".repeat(4097)),
    ] {
        assert!(
            parse("a.py", text).is_none(),
            "{}",
            &text[..text.len().min(60)]
        );
    }
}
