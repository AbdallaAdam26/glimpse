use super::super::analyze;

fn check(path: &str, text: &str, expected: &[(&str, usize, bool)]) {
    let index = analyze(path, text, false).unwrap().structure.unwrap();
    let evidence = &index.symbols[0].evidence;
    assert!(!evidence.truncated);
    let actual: Vec<_> = evidence
        .sites
        .iter()
        .map(|site| {
            let line = text.lines().nth(site.line - 1).unwrap();
            assert!(line[site.column..].starts_with(site.keyword));
            (site.keyword, site.line, site.guard)
        })
        .collect();
    assert_eq!(actual, expected, "{path}");
}

#[test]
fn js_scopes_and_branch_shapes() {
    let source = r#"const run = async x => {
        function nested() { return 1 }
        const fn = () => { throw 2 }
        const obj = { method() { return 3 } }
        const s = `return ${await hidden()}`; // throw
        if (x) return 4
        if (x) { return 5 } else { throw 6 }
        if (x) { work(); return 7 }
        return await done()
    }"#;
    for path in ["a.js", "a.ts", "a.tsx"] {
        check(
            path,
            source,
            &[
                ("return", 6, true),
                ("return", 7, false),
                ("throw", 7, false),
                ("return", 8, false),
                ("return", 9, false),
                ("await", 9, false),
            ],
        );
    }
}

#[test]
fn python_nested_and_conditional_returns() {
    let source = r#"async def work(x):
    async def nested():
        return await x()
    class C:
        def f(self): raise ValueError
    s = "raise return" # await
    if x:
        return None
    if x: return 2
    elif x: raise ValueError
    return await x()
"#;
    check(
        "a.py",
        source,
        &[
            ("return", 8, true),
            ("return", 9, false),
            ("raise", 10, false),
            ("return", 11, false),
            ("await", 11, false),
        ],
    );
    check("a.pyi", source, &[]);
}

#[test]
fn rust_skips_macro_tokens_closures_and_nested_scopes() {
    let source = r#"impl A {
    async fn test(&self) {
        fn inner(){ return; }
        let f = || { return; };
        let g = async move { work().await };
        macro_rules! fake { () => { return 1 } }
        fake!(return 2, hidden.await);
        if ok { return; }
        return café().await.await;
    }
}"#;
    check(
        "a.rs",
        source,
        &[
            ("return", 8, true),
            ("return", 9, false),
            ("await", 9, false),
            ("await", 9, false),
        ],
    );
}

#[test]
fn syntax_limit_is_per_function_and_keeps_calls() {
    let text = format!(
        "function a() {{ {} b() }}\nfunction b() {{ return 1 }}",
        "if(x) return;".repeat(33)
    );
    let index = analyze("a.js", &text, false).unwrap().structure.unwrap();
    assert_eq!(index.symbols[0].evidence.sites.len(), 32);
    assert!(index.symbols[0].evidence.truncated);
    assert_eq!(index.symbols[1].evidence.sites.len(), 1);
    assert_eq!(index.calls[0].target, Some(2));
}

#[test]
fn guard_comments_do_not_count_as_statements() {
    check(
        "a.js",
        "function f(bad) { if (bad) { /* explanation */ return; /* done */ } }",
        &[("return", 1, true)],
    );
}
