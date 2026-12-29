use super::*;
use crate::workspace::overview::run;

const PATHS: [&str; 5] = [
    "README.md",
    "src/cache.ts",
    "src/index.ts",
    "src/middleware.ts",
    "src/session.ts",
];

fn atlas() -> (TempDir, PathBuf, Workspace, String) {
    let temp = tempdir().unwrap();
    let root = temp.path().canonicalize().unwrap().join("atlas-api");
    fs::create_dir_all(root.join("src")).unwrap();
    let fixture = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../tests/fixtures/atlas-api");
    for path in PATHS {
        fs::write(root.join(path), fs::read(fixture.join(path)).unwrap()).unwrap();
    }

    let mut workspace = Workspace::default();
    let grant = workspace.select(Some(root.clone())).unwrap().unwrap();
    assert_eq!(grant.name, "atlas-api");
    (temp, root, workspace, grant.id)
}

fn snapshot(workspace: &Workspace, id: &str) -> serde_json::Value {
    let current = || workspace.current(id).map(|_| ());
    json!(run(workspace.current(id).unwrap(), current).unwrap())
}

#[test]
fn atlas_api_overview_and_import_chain() {
    let (_temp, root, workspace, grant) = atlas();
    let id = grant.as_str();
    assert_eq!(
        snapshot(&workspace, id),
        json!({
            "paths":PATHS,
            "readme":{"relativePath":"README.md","text":fs::read_to_string(root.join("README.md")).unwrap()},
            "truncated":false,"skipped":0
        })
    );

    let mut session = Session::default();
    for (source, name, specifier, target) in [
        (
            "src/index.ts",
            "requireAuth",
            "./middleware",
            "src/middleware.ts",
        ),
        (
            "src/middleware.ts",
            "validateSession",
            "./session",
            "src/session.ts",
        ),
        ("src/session.ts", "readCache", "./cache", "src/cache.ts"),
    ] {
        let document = json!(workspace.open(id, source, &mut session).unwrap());
        let path = document["path"].as_str().unwrap();
        let text = document["text"].as_str().unwrap();
        assert!(text.contains(&format!("import {{ {name} }} from '{specifier}'")));
        let peek = workspace
            .peek_import(id, path, specifier, &session)
            .unwrap_or_else(|err| panic!("{source} -> {specifier}: {err}"));
        assert_eq!(peek.relative_path, target);
        assert_eq!(peek.text, fs::read_to_string(root.join(target)).unwrap());
        assert!(peek.text.contains(&format!("export function {name}(")));
        assert_eq!(session.active_workspace(), Some((id, source)));
    }
}

#[test]
fn atlas_api_new_exclusion_blocks_previously_visible_source() {
    let (_temp, root, workspace, grant) = atlas();
    let id = grant.as_str();
    let mut session = Session::default();
    let document = json!(workspace.open(id, "src/session.ts", &mut session).unwrap());
    let path = document["path"].as_str().unwrap();
    let visible = workspace
        .peek_import(id, path, "./cache", &session)
        .unwrap();
    assert_eq!(visible.relative_path, "src/cache.ts");
    assert_eq!(
        visible.text,
        fs::read_to_string(root.join("src/cache.ts")).unwrap()
    );
    fs::write(root.join(".glimpseignore"), "src/cache.ts\n").unwrap();
    for specifier in ["./cache", "./cache.ts"] {
        assert!(
            workspace
                .peek_import(id, path, specifier, &session)
                .is_err()
        );
        assert_eq!(
            workspace
                .resolve_imports(id, path, &[specifier.into()], &session)
                .unwrap(),
            vec![None]
        );
    }
    assert_eq!(
        snapshot(&workspace, id)["paths"],
        json!([
            "README.md",
            "src/index.ts",
            "src/middleware.ts",
            "src/session.ts"
        ])
    );
    assert_eq!(session.active_workspace(), Some((id, "src/session.ts")));
}
