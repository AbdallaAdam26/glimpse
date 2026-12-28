use super::*;

#[test]
fn direct_calls_have_exact_owners_targets_and_utf8_offsets() {
    let text = "pub fn run() {\r\n    let s = \"中\"; step();\r\n}\r\nfn step() {\r\n    step(); run();\r\n}";
    let index = parse("demo.rs", text).unwrap();
    let calls: Vec<_> = index
        .calls
        .iter()
        .map(|call| {
            assert!(text.lines().nth(call.line - 1).unwrap()[call.column..].starts_with(call.name));
            (
                call.caller.unwrap(),
                call.line,
                call.column,
                call.name,
                call.target.unwrap(),
            )
        })
        .collect();
    assert_eq!(
        calls,
        [
            (1, 2, "    let s = \"中\"; ".len(), "step", 4),
            (4, 5, 4, "step", 4),
            (4, 5, 12, "run", 1),
        ]
    );
}

#[test]
fn uncertain_files_keep_symbols_and_evidence_without_links() {
    for prefix in [
        "use crate::other::step;",
        "use super::*;",
        "extern crate imported;",
        "macro_rules! make { () => {} }",
        "make!();",
        "#![allow(dead_code)]",
        "fn step() {}",
        "#[cfg(test)] fn step() {}",
        "#[cfg_attr(test,replace)]",
        "#[inline]",
        "fn r#step() {}",
        "struct step;",
        "const step: fn() = other;",
        "static step: fn() = other;",
    ] {
        let source = format!("{prefix}\nfn step() {{}}\nfn caller() {{ return step(); }}");
        let index = parse("demo.rs", &source).unwrap();
        assert!(index.calls.iter().all(|c| c.target.is_none()), "{prefix}");
        let caller = index.symbols.last().unwrap();
        assert_eq!(caller.name, "caller");
        assert_eq!(caller.evidence.sites[0].keyword, "return");
    }
}

#[test]
fn patterns_imports_and_nested_bindings_cannot_resolve_to_free_functions() {
    for caller in [
        "fn f(self) { step(); }",
        "fn f(self: Self) { step(); }",
        "fn f(x) { step(); }",
        "fn f(step: fn()) { step(); }",
        "fn f() { let r#step = other; step(); }",
        "fn f() { let (step, _) = pair; step(); }",
        "fn f() { let Config { step } = config; step(); }",
        "fn f() { if let Some(step) = cb { step(); } }",
        "fn f() { match cb { Some(step) => step(), _ => () } }",
        "fn f() { for step in items { step(); } }",
        "fn f() { step(); fn step() {} }",
        "fn f() { use other::callback as step; step(); }",
        "fn f() { use other::*; step(); }",
        "fn f() { make!(); step(); }",
        "fn f() { #[cfg(test)] step(); }",
        "fn f() { let cb = || step(); }",
        "fn f() { async move { step(); }; }",
        "fn f() { fn inner() { step(); } }",
        "fn f() { (step)(); }",
        "fn f() { step::<i32>(); }",
        "fn f() { obj.step(); other::step(); }",
        "mod nested { fn f() { step(); } }",
        "impl Foo { fn f(&self) { step(); } }",
        "trait Example { fn f() { step(); } }",
        "fn f() { let s = \"step()\"; /* step() */ }",
    ] {
        let source = format!("fn step() {{}}\n{caller}");
        let index = parse("demo.rs", &source).unwrap_or_else(|| panic!("{caller}"));
        assert!(index.calls.iter().all(|c| c.target.is_none()), "{caller}");
    }
}

#[test]
fn call_overflow_drops_all_links_and_preserves_rust_structure() {
    let source = format!(
        "fn step() {{}}\nfn run() {{ {} return; }}",
        "step();".repeat(4097)
    );
    let now = Instant::now();
    let index = analyze_with_clock("demo.rs", &source, false, &|| now)
        .unwrap()
        .structure
        .unwrap();
    assert_eq!(index.symbols.len(), 2);
    assert_eq!(index.symbols[1].evidence.sites[0].keyword, "return");
    assert!(index.calls.is_empty());
}
