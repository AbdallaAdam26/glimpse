use super::*;
use crate::language::analyze;

fn inspect(path: &str, text: &str) -> Vec<Finding> {
    let index = analyze(path, text, false).unwrap().structure.unwrap();
    index.insights(&index.symbols[0], text)
}

fn locations(path: &str, text: &str) -> Vec<(String, usize, String)> {
    inspect(path, text)
        .into_iter()
        .map(|finding| {
            let line = text.lines().nth(finding.line - 1).unwrap();
            let token = &line[finding.column..finding.column + finding.bytes];
            (
                finding.label.split_once(" · ").unwrap().0.to_owned(),
                finding.line,
                token.to_owned(),
            )
        })
        .collect()
}

#[test]
fn guards_and_skipped_calls_point_to_different_tokens() {
    for (path, text) in [
        (
            "a.ts",
            "function run(id: string) {\r\n if (!id) {\r\n  return null;\r\n }\r\n return lookup(id);\r\n}",
        ),
        (
            "a.py",
            "def run(id):\n    if not id:\n        return None\n    # next\n    return lookup(id)",
        ),
        (
            "a.rs",
            "fn run(id: bool) {\n if !id {\n   return;\n }\n lookup(id);\n}",
        ),
    ] {
        assert_eq!(
            locations(path, text),
            [
                ("Behavior".into(), 3, "return".into()),
                ("Strength".into(), 5, "lookup".into())
            ],
            "{path}"
        );
    }
}

#[test]
fn direct_adjacent_awaits_include_bindings_and_tail_returns() {
    for (path, text) in [
        (
            "a.js",
            "const run = async () => {\n const x = await first();\n return await second(x);\n}",
        ),
        (
            "a.py",
            "async def run():\n    x = await first()\n    return await second(x)",
        ),
        (
            "a.rs",
            "impl Job { async fn run(&self) {\n let x = first().await;\n second(x).await;\n} }",
        ),
    ] {
        assert_eq!(
            locations(path, text),
            [
                ("Behavior".into(), 2, "await".into()),
                ("Tradeoff".into(), 3, "await".into())
            ],
            "{path}"
        );
    }
}

#[test]
fn no_inference_across_scopes_branches_or_intervening_operations() {
    for body in [
        "if (test()) return; lookup()",
        "if (1 === 2) return; lookup()",
        "if (x) return load(); lookup()",
        "if (x) return; else lookup()",
        "if (x) { run(); return; } lookup()",
        "if (x) await a(); else await b()",
        "await a(); async function inner(){ await b() }",
        "await a(); (() => b())(); await c()",
        "await a(); return; await b()",
        "await a(); if (x) await b()",
        "await a(); log(); await b()",
        "return await a(); await b()",
        "await a(); await b?.()",
        "await a(); await b(await c())",
        "await a; await b",
        "await Promise.all([a(),b()])",
        "try { if (x) return; lookup() } finally { cleanup() }",
        "const s = 'if(x) return'; /* await a(); await b(); */",
    ] {
        let text = format!("async function run(x) {{ {body} }}");
        assert!(inspect("a.js", &text).is_empty(), "{body}");
    }
    for (path, text) in [
        (
            "a.py",
            "async def run():\n    await a()\n    async def inner(): await b()",
        ),
        (
            "a.py",
            "async def run():\n    if ok: return\n    else: lookup()",
        ),
        ("a.pyi", "def run(): return 42"),
        ("a.rs", "async fn run(){ a().await; async { b().await }; }"),
        (
            "a.rs",
            "async fn run(){ a().await; #[cfg(test)] b().await; }",
        ),
        ("a.rs", "fn run(){ if ok { return; } fake!(lookup()); }"),
    ] {
        assert!(
            inspect(path, text)
                .iter()
                .all(|f| f.label.starts_with("Behavior")),
            "{text}"
        );
    }
}

#[test]
fn malformed_and_oversized_sources_and_truncated_evidence_do_not_produce_insights() {
    for (path, text) in [
        ("x.ts", "function f( { if(x) return; read()"),
        ("x.py", "def f(: return 1"),
        ("x.rs", "fn run(){ if x { return; } lookup();"),
    ] {
        assert!(analyze(path, text, false).is_none());
    }
    for excess in [
        " ".repeat(8192),
        "x();".repeat(64),
        "if(x) return;".repeat(33),
    ] {
        let text = format!("function run(x) {{ if(x) return; lookup(); {excess} }}");
        assert!(inspect("a.js", &text).is_empty());
    }
}

#[test]
fn rust_method_guard_and_split_postfix_await_use_real_lines() {
    let text = "impl C { fn get(&self, clé: &str) {\n if clé.is_empty() { return; }\n let value =\n fetch(clé);\n} }";
    assert_eq!(
        locations("x.rs", text),
        [
            ("Behavior".into(), 2, "return".into()),
            ("Strength".into(), 4, "fetch".into())
        ]
    );
    let text = "async fn run() {\n let x=load()\n .await?;\n save(x)\n .await?;\n}";
    assert_eq!(
        locations("x.rs", text),
        [
            ("Behavior".into(), 3, "await".into()),
            ("Tradeoff".into(), 5, "await".into())
        ]
    );
}

#[test]
fn throws_raises_and_plain_returns_are_behavior_only() {
    for (path, text, token) in [
        (
            "x.ts",
            "function run(x) { if(!x) throw new Error(); load(x) }",
            "throw",
        ),
        (
            "x.py",
            "def run(x):\n    if not x: raise ValueError()\n    load(x)",
            "raise",
        ),
        ("x.rs", "fn run() -> i32 { return 42; }", "return"),
    ] {
        let rows = locations(path, text);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].0, "Behavior");
        assert_eq!(rows[0].2, token);
    }
}

#[test]
fn single_python_statement_keeps_its_body() {
    for source in ["def answer(): return 42", "def answer():\n    return 42"] {
        assert_eq!(
            locations("a.py", source),
            [("Behavior".into(), source.lines().count(), "return".into())]
        );
    }
}
