use super::*;

pub(super) fn batch(p: &Project, specs: &[&str]) -> io::Result<Vec<Option<String>>> {
    let specs: Vec<_> = specs.iter().map(|s| s.to_string()).collect();
    p.workspace
        .resolve_imports(&p.id, &p.source, &specs, &p.session)
}

#[test]
fn ordered_paths_only_with_independent_misses_and_no_session_changes() {
    let mut p = Project::new();
    fs::create_dir(p.root.join("src/ui")).unwrap();
    fs::write(p.root.join("src/ui/index.tsx"), "component").unwrap();
    fs::write(p.root.join("src/helper.ts"), "export const value = 2").unwrap();
    fs::write(p.root.join("src/helper.js"), "ambiguous").unwrap();
    fs::write(p.root.join("shared.mjs"), "shared").unwrap();
    p.session
        .save(
            &p.source,
            "import { value } from './helper'",
            "updated".into(),
        )
        .unwrap();
    p.session.set_source_read_only(true);
    let history = p.session.list_history(&p.source).unwrap();
    let paths = batch(
        &p,
        &[
            "./ui",
            "./missing",
            "./helper",
            "package",
            "./helper.ts",
            "../../outside",
            "../shared",
            "node:fs",
            "./ui/index.tsx",
        ],
    )
    .unwrap();
    assert_eq!(
        json!(paths),
        json!([
            "src/ui/index.tsx",
            null,
            null,
            null,
            "src/helper.ts",
            null,
            "shared.mjs",
            null,
            "src/ui/index.tsx"
        ])
    );
    assert!(p.session.source_read_only());
    assert_eq!(
        json!(p.session.list_history(&p.source).unwrap()),
        json!(history)
    );
    p.session.set_source_read_only(false);
    p.session
        .save(&p.source, "updated", "still active".into())
        .unwrap();
}

#[test]
fn validates_batch_shape_and_active_grant_even_without_matches() {
    let mut p = Project::new();
    assert!(batch(&p, &[]).unwrap().is_empty());
    let specs: Vec<_> = (0..17).map(|i| format!("./item{i}")).collect();
    let specs: Vec<_> = specs.iter().map(String::as_str).collect();
    assert_eq!(batch(&p, &specs[..16]).unwrap(), vec![None; 16]);
    assert!(batch(&p, &specs).is_err());
    assert!(batch(&p, &["./x", "./x"]).is_err());
    assert!(batch(&p, &[""]).is_err());
    assert!(batch(&p, &[&"é".repeat(2049)]).is_err());
    assert!(
        p.workspace
            .resolve_imports(&p.id, "src/main.ts", &[], &p.session)
            .is_err()
    );
    assert!(
        p.workspace
            .resolve_imports(&p.id, &p.source, &[], &Session::default())
            .is_err()
    );
    let fresh = p.workspace.select(Some(p.root.clone())).unwrap().unwrap();
    assert!(batch(&p, &["./missing"]).is_err());
    p.id = fresh.id;
    fs::rename(&p.source, p.root.join("src/old.ts")).unwrap();
    fs::write(&p.source, "replaced").unwrap();
    assert!(batch(&p, &["./old.ts"]).is_err());
    assert!(batch(&python::project("src/main.txt"), &["./main.ts"]).is_err());
}

#[test]
fn validates_text_and_current_rules_with_peek_limits() {
    let p = Project::new();
    fs::write(p.root.join("src/ok.ts"), vec![b'x'; PEEK_LIMIT as usize]).unwrap();
    fs::write(
        p.root.join("src/large.ts"),
        vec![b'x'; PEEK_LIMIT as usize + 1],
    )
    .unwrap();
    for (name, data) in [("nul", 0), ("bad", 0xff)] {
        fs::write(p.root.join(format!("src/{name}.ts")), [data]).unwrap();
    }
    fs::write(p.root.join("src/credentials.ts"), "fixture").unwrap();
    let paths = batch(
        &p,
        &["./large", "./ok.ts", "./bad", "./nul.ts", "./credentials"],
    )
    .unwrap();
    assert_eq!(json!(paths), json!([null, "src/ok.ts", null, null, null]));
    fs::write(p.root.join(".glimpseignore"), "src/ok.ts").unwrap();
    assert_eq!(batch(&p, &["./ok.ts", "./ok"]).unwrap(), [None, None]);
    fs::write(p.root.join("src/.gitignore"), "main.ts").unwrap();
    assert!(batch(&p, &["./ok"]).is_err());
}

#[test]
fn python_uses_only_unambiguous_nonself_siblings() {
    let p = python::project("src/client.py");
    fs::write(p.root.join("src/helpers.py"), "def run(): pass").unwrap();
    fs::write(p.root.join("src/helpers.ts"), "other").unwrap();
    let paths = batch(
        &p,
        &[
            ".helpers",
            ".client",
            "..helpers",
            "./helpers.ts",
            ".helpers.run",
        ],
    )
    .unwrap();
    assert_eq!(
        json!(paths),
        json!(["src/helpers.py", null, null, null, null])
    );
    fs::create_dir(p.root.join("src/helpers")).unwrap();
    fs::write(p.root.join(".gitignore"), "helpers/").unwrap();
    assert_eq!(batch(&p, &[".helpers"]).unwrap(), [None]);
}

#[cfg(unix)]
#[test]
fn links_and_normalized_link_segments_cannot_resolve() {
    use std::os::unix::fs::symlink;
    let p = Project::new();
    fs::write(p.root.join("src/ok.js"), "ok").unwrap();
    symlink("ok.js", p.root.join("src/link.js")).unwrap();
    symlink(&p.root, p.root.join("src/dir")).unwrap();
    let paths = batch(&p, &["./link.js", "./dir/../ok.js", "./ok"]).unwrap();
    assert_eq!(json!(paths), json!([null, null, "src/ok.js"]));
}
