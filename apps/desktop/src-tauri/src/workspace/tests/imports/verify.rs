mod activation;
mod python;
mod rust;

use super::*;

const CALLER: &str = "src/main.ts";

impl Project {
    fn target(relative: &str) -> Self {
        Self::target_with_text(relative, "export function value() {}")
    }

    fn target_with_text(relative: &str, text: &str) -> Self {
        let mut project = Self::new();
        let target = project.root.join(relative);
        fs::create_dir_all(target.parent().unwrap()).unwrap();
        fs::write(&target, text).unwrap();
        project
            .workspace
            .open(&project.id, relative, &mut project.session)
            .unwrap();
        project.source = target.into_os_string().into_string().unwrap();
        project
    }

    fn verifies(&self, importer: &str, specifier: &str) -> bool {
        self.workspace
            .verify_import(&self.id, &self.source, importer, specifier, &self.session)
    }
}

#[test]
fn verifies_from_importer_and_preserves_active_grant_and_history() {
    let mut p = Project::target("src/helper.ts");
    let original = "export function value() {}";
    let updated = "export function value() { return 1 }";
    p.session.save(&p.source, original, updated.into()).unwrap();
    let history = p.session.list_history(&p.source).unwrap();
    fs::create_dir(p.root.join("ui")).unwrap();
    fs::write(
        p.root.join("ui/view.tsx"),
        "import { value as local } from '../src/helper'; local()",
    )
    .unwrap();
    assert!(p.verifies("ui/view.tsx", "../src/helper"));
    assert!(!p.verifies("ui/view.tsx", "./helper"));
    assert!(p.verifies(CALLER, "./helper"));
    assert!(p.verifies(CALLER, "./helper.ts"));
    assert!(!p.verifies("src/helper.ts", "./helper"));
    assert!(!p.verifies(CALLER, "../ui/view.tsx"));
    assert!(!p.verifies(CALLER, "../../project/src/helper.ts"));
    assert!(!p.verifies(CALLER, "helper"));
    let caller = p.root.join(CALLER);
    assert!(
        p.session
            .save(
                caller.to_str().unwrap(),
                "import { value } from './helper'",
                "oops".into()
            )
            .is_err()
    );
    assert_eq!(p.session.list_history(&p.source).unwrap().len(), 1);
    assert_eq!(
        p.session.read_history(&p.source, &history[0].id).unwrap(),
        original
    );
    p.session.save(&p.source, updated, original.into()).unwrap();
}

#[test]
fn rejects_ambiguous_extension_and_index_but_accepts_explicit_paths() {
    let p = Project::target("src/helper/index.mjs");
    assert!(p.verifies(CALLER, "./helper"));
    fs::write(p.root.join("src/helper.ts"), "other").unwrap();
    assert!(!p.verifies(CALLER, "./helper"));
    assert!(p.verifies(CALLER, "./helper/"));
    fs::write(p.root.join("src/helper/index.ts"), "other").unwrap();
    assert!(!p.verifies(CALLER, "./helper/"));
    assert!(!p.verifies(CALLER, "./helper/index"));
    assert!(p.verifies(CALLER, "./helper/index.mjs"));
}

#[test]
fn rejects_ineligible_importers_targets_and_ignored_parent_steps() {
    let p = Project::target("src/helper.ts");
    for name in ["src/main.txt", "src/credentials.js", "src/.hidden.ts"] {
        fs::write(p.root.join(name), "text").unwrap();
        assert!(!p.verifies(name, "./helper"));
    }
    for name in [
        "src/missing.ts",
        "../src/main.ts",
        "src/../src/main.ts",
        &p.source,
    ] {
        assert!(!p.verifies(name, "./helper"));
    }
    fs::create_dir(p.root.join("src/skip")).unwrap();
    let rules = p.root.join("src/.gitignore");
    fs::write(&rules, "skip/").unwrap();
    assert!(!p.verifies(CALLER, "./skip/../helper.ts"));
    for name in ["main.ts", "helper.ts"] {
        fs::write(&rules, name).unwrap();
        assert!(!p.verifies(CALLER, "./helper.ts"));
    }
    fs::write(&rules, "").unwrap();
    fs::File::create(p.root.join(CALLER))
        .unwrap()
        .set_len(PEEK_LIMIT + 1)
        .unwrap();
    assert!(!p.verifies(CALLER, "./helper.ts"));
    let p = Project::target("src/helper.txt");
    assert!(!p.verifies(CALLER, "./helper.txt"));
}

#[test]
fn rejects_inactive_replaced_and_out_of_workspace_targets() {
    let mut p = Project::target("src/helper.ts");
    assert!(
        !p.workspace
            .verify_import(&p.id, &p.source, CALLER, "./helper", &Session::default())
    );
    assert!(
        !p.workspace
            .verify_import(&p.id, "src/helper.ts", CALLER, "./helper", &p.session)
    );
    let fresh = p.workspace.select(Some(p.root.clone())).unwrap().unwrap();
    assert!(!p.verifies(CALLER, "./helper"));
    p.id = fresh.id;
    assert!(p.verifies(CALLER, "./helper"));
    fs::rename(&p.source, p.root.join("src/old.ts")).unwrap();
    fs::write(&p.source, "export function value() {}").unwrap();
    assert!(!p.verifies(CALLER, "./helper.ts"));
    p.workspace
        .open(&p.id, "src/helper.ts", &mut p.session)
        .unwrap();
    let other = p._temp.path().canonicalize().unwrap().join("other");
    fs::create_dir_all(other.join("src")).unwrap();
    for file in [CALLER, "src/helper.ts"] {
        fs::write(other.join(file), "text").unwrap();
    }
    p.id = p.workspace.select(Some(other)).unwrap().unwrap().id;
    assert!(!p.verifies(CALLER, "./helper.ts"));
}

#[cfg(unix)]
#[test]
fn rejects_links_on_either_side_and_in_normalized_specifiers() {
    use std::os::unix::fs::symlink;
    let p = Project::target("src/helper.ts");
    symlink(p.root.join(CALLER), p.root.join("src/link.ts")).unwrap();
    symlink(&p.source, p.root.join("src/alias.ts")).unwrap();
    symlink(p._temp.path(), p.root.join("src/link")).unwrap();
    assert!(!p.verifies("src/link.ts", "./helper.ts"));
    assert!(!p.verifies(CALLER, "./alias.ts"));
    assert!(!p.verifies(CALLER, "./link/../helper.ts"));
    let moved = p.root.join("src/moved.ts");
    fs::rename(&p.source, &moved).unwrap();
    symlink(moved, &p.source).unwrap();
    assert!(!p.verifies(CALLER, "./helper.ts"));
}
