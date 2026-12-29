use super::*;

struct Project {
    _temp: TempDir,
    root: PathBuf,
    workspace: Workspace,
    id: String,
    session: Session,
    source: String,
}

impl Project {
    fn new() -> Self {
        let (temp, root, workspace, id) = fixture();
        fs::create_dir(root.join("src")).unwrap();
        let main = root.join("src/main.ts");
        fs::write(&main, "import { value } from './helper'").unwrap();
        let mut session = Session::default();
        workspace.open(&id, "src/main.ts", &mut session).unwrap();
        Self {
            _temp: temp,
            root,
            workspace,
            id,
            session,
            source: main.into_os_string().into_string().unwrap(),
        }
    }

    fn peek(&self, specifier: &str) -> io::Result<Peek> {
        self.workspace
            .peek_import(&self.id, &self.source, specifier, &self.session)
    }
}

#[test]
fn resolves_relative_paths_and_preserves_the_source_grant_and_history() {
    let mut p = Project::new();
    let target = p.root.join("src/helper.ts");
    let text = "export const value = '🦀'\r\n";
    fs::write(&target, text).unwrap();
    fs::create_dir(p.root.join("src/nested")).unwrap();
    fs::write(p.root.join("shared.mjs"), "shared").unwrap();
    p.session
        .save(
            &p.source,
            "import { value } from './helper'",
            "import './helper'".into(),
        )
        .unwrap();
    let history = p.session.list_history(&p.source).unwrap();
    for specifier in [
        "./helper",
        "./helper.ts",
        "././helper",
        "./nested/../helper.ts",
        "../src/helper",
    ] {
        assert_eq!(
            serde_json::to_value(p.peek(specifier).unwrap()).unwrap(),
            json!({"relativePath":"src/helper.ts","text":text})
        );
    }
    assert_eq!(p.peek("../shared.mjs").unwrap().text, "shared");
    assert_eq!(p.peek("../shared").unwrap().relative_path, "shared.mjs");
    assert!(
        p.session
            .save(target.to_str().unwrap(), text, "change".into())
            .is_err()
    );
    assert_eq!(fs::read_to_string(target).unwrap(), text);
    assert_eq!(p.session.list_history(&p.source).unwrap().len(), 1);
    assert_eq!(
        p.session.read_history(&p.source, &history[0].id).unwrap(),
        "import { value } from './helper'"
    );
    p.session
        .save(&p.source, "import './helper'", "still active".into())
        .unwrap();
}

#[test]
fn resolves_file_and_index_variants_without_directory_scans() {
    let p = Project::new();
    for ext in ["js", "jsx", "mjs", "cjs", "ts", "tsx", "mts", "cts"] {
        let module = format!("src/mod-{ext}");
        fs::create_dir(p.root.join(&module)).unwrap();
        let index = format!("{module}/index.{ext}");
        fs::write(p.root.join(&index), ext).unwrap();
        assert_eq!(
            p.peek(&format!("./mod-{ext}")).unwrap().relative_path,
            index
        );
        assert_eq!(p.peek(&format!("./mod-{ext}/")).unwrap().text, ext);
        assert_eq!(
            p.peek(&format!("./mod-{ext}/index.{ext}")).unwrap().text,
            ext
        );
    }
    fs::write(p.root.join("index.ts"), "root").unwrap();
    assert_eq!(p.peek("../").unwrap().relative_path, "index.ts");
}

#[test]
fn ambiguity_is_decided_before_decoding_any_candidate() {
    let p = Project::new();
    fs::write(p.root.join("src/a.js"), [0xff]).unwrap();
    fs::write(p.root.join("src/a.ts"), "typed").unwrap();
    fs::create_dir(p.root.join("src/b")).unwrap();
    fs::write(p.root.join("src/b.tsx"), "component").unwrap();
    fs::write(p.root.join("src/b/index.js"), "index").unwrap();
    for name in ["./a", "./b"] {
        assert!(
            p.peek(name)
                .err()
                .unwrap()
                .to_string()
                .contains("Ambiguous")
        );
    }
    assert_eq!(p.peek("./a.ts").unwrap().text, "typed");
    assert_eq!(p.peek("./b/index.js").unwrap().text, "index");
    assert!(p.peek("./a.js").is_err());
    fs::write(p.root.join("src/b.tsx"), vec![b'x'; 512 * 1024 + 1]).unwrap();
    assert!(
        p.peek("./b.tsx")
            .err()
            .unwrap()
            .to_string()
            .contains("512 KiB")
    );
}

#[test]
fn rejects_nonlocal_or_unsupported_paths_and_every_root_escape() {
    let p = Project::new();
    fs::write(p.root.join("src/helper.ts"), "inside").unwrap();
    fs::write(p.root.join("src/helper.json"), "{}").unwrap();
    fs::write(p._temp.path().join("outside.ts"), "outside").unwrap();
    for name in [
        "",
        "helper",
        "node:fs",
        "https://host/file.ts",
        "file:///tmp/a.js",
        "/src/helper.ts",
        "C:/src/helper.ts",
        "./helper.json",
        "./helper.ts?raw",
        "./helper.ts#hash",
        "./helper%2ets",
        "./${name}.ts",
        "./\\helper.ts",
        ".//helper.ts",
        "./helper.ts\0",
        "../../outside.ts",
        "../../project/src/helper.ts",
        "./../..",
        "./missing",
        "./helper.js",
    ] {
        assert!(p.peek(name).is_err(), "{name}");
    }
}

#[test]
fn requires_current_root_and_exact_active_source_identity() {
    let mut p = Project::new();
    fs::write(p.root.join("src/helper.ts"), "inside").unwrap();
    let other = p.root.join("src/other.ts");
    fs::write(&other, "other").unwrap();
    for path in [other.to_str().unwrap(), "src/main.ts"] {
        assert!(
            p.workspace
                .peek_import(&p.id, path, "./helper", &p.session)
                .is_err()
        );
    }
    assert!(
        p.workspace
            .peek_import(&p.id, &p.source, "./helper", &Session::default())
            .is_err()
    );
    let fresh = p.workspace.select(Some(p.root.clone())).unwrap().unwrap();
    assert!(p.peek("./helper").is_err());
    p.id = fresh.id;
    assert!(p.peek("./helper").is_ok());
    fs::rename(&p.source, p.root.join("src/previous.ts")).unwrap();
    fs::write(&p.source, "replacement").unwrap();
    assert!(p.peek("./helper").is_err());
    let outside = p._temp.path().canonicalize().unwrap().join("other.ts");
    fs::write(&outside, "external").unwrap();
    p.session.open(Some(outside.clone())).unwrap();
    assert!(
        p.workspace
            .peek_import(
                &p.id,
                outside.to_str().unwrap(),
                "./project/src/helper",
                &p.session
            )
            .is_err()
    );
}

#[test]
fn rechecks_ignored_sources_targets_and_intermediate_directories() {
    let p = Project::new();
    fs::create_dir(p.root.join("src/skip")).unwrap();
    fs::write(p.root.join("src/helper.ts"), "inside").unwrap();
    fs::write(p.root.join("src/credentials.ts"), "fixture").unwrap();
    let rules = p.root.join("src/.gitignore");
    fs::write(&rules, "skip/\n").unwrap();
    assert!(p.peek("./skip/../helper").is_err());
    assert!(p.peek("./credentials.ts").is_err());
    for pattern in ["helper.ts", "main.ts"] {
        fs::write(&rules, pattern).unwrap();
        assert!(p.peek("./helper.ts").is_err());
        assert!(p.peek("./helper").is_err());
    }
}

#[cfg(unix)]
#[test]
fn rejects_linked_candidates_and_parent_segments_even_when_normalized_away() {
    use std::os::unix::fs::symlink;
    let p = Project::new();
    let outside = p._temp.path().join("outside.ts");
    fs::write(&outside, "outside").unwrap();
    fs::write(p.root.join("src/helper.ts"), "inside").unwrap();
    symlink(&outside, p.root.join("src/alias.ts")).unwrap();
    symlink(p._temp.path(), p.root.join("src/link")).unwrap();
    fs::hard_link(&outside, p.root.join("src/hard.ts")).unwrap();
    for spec in [
        "./alias",
        "./alias.ts",
        "./hard",
        "./link/outside",
        "./link/../helper.ts",
    ] {
        assert!(p.peek(spec).is_err(), "{spec}");
    }
}

#[test]
fn absent_ignored_directory_does_not_mask_a_permitted_sibling_file() {
    let p = Project::new();
    fs::write(p.root.join("src/helper.ts"), "value").unwrap();
    fs::write(p.root.join(".gitignore"), "helper/\n").unwrap();
    assert_eq!(p.peek("./helper").unwrap().text, "value");
}

mod attachment;
mod batch;
mod python;
mod reexport;
mod rust;
mod stems;
mod verify;
