mod preflight;

use super::*;
use serde_json::json;
use std::fs;
use tempfile::{TempDir, tempdir};

fn fixture() -> (TempDir, PathBuf, Workspace, String) {
    let temp = tempdir().unwrap();
    let root = temp.path().canonicalize().unwrap().join("project");
    fs::create_dir(&root).unwrap();
    let mut workspace = Workspace::default();
    let selection = workspace.select(Some(root.clone())).unwrap().unwrap();
    assert_eq!(selection.name, "project");
    assert_eq!(
        serde_json::to_value(&selection).unwrap(),
        json!({"name":"project","id":selection.id})
    );
    (temp, root, workspace, selection.id)
}

fn names(workspace: &Workspace, id: &str, path: &str) -> Vec<String> {
    workspace
        .list(id, path)
        .unwrap()
        .entries
        .into_iter()
        .map(|e| e.name)
        .collect()
}

#[test]
fn workspace_open_preserves_source_read_only_and_unlock_keeps_conflict_checks() {
    let (_temp, root, workspace, id) = fixture();
    let file = root.join("demo.ts");
    fs::write(&file, "original").unwrap();
    let path = file.to_str().unwrap();
    let mut session = Session::default();
    assert!(session.set_source_read_only(true));
    workspace.open(&id, "demo.ts", &mut session).unwrap();
    assert!(session.source_read_only());
    assert!(session.save(path, "original", "draft".into()).is_err());
    assert_eq!(fs::read_to_string(&file).unwrap(), "original");
    fs::write(&file, "external").unwrap();
    assert!(!session.set_source_read_only(false));
    assert!(session.save(path, "original", "draft".into()).is_err());
    assert_eq!(fs::read_to_string(&file).unwrap(), "external");
    assert!(session.list_history(path).unwrap().is_empty());
}

#[test]
fn lists_one_directory_and_opens_into_the_existing_session() {
    let (_temp, root, workspace, id) = fixture();
    fs::create_dir(root.join("src")).unwrap();
    fs::write(root.join("a.txt"), "a").unwrap();
    let file = root.join("src/🦀.rs");
    fs::write(&file, "α\r\n").unwrap();
    assert_eq!(names(&workspace, &id, ""), ["src", "a.txt"]);
    assert_eq!(
        serde_json::to_value(workspace.list(&id, "src").unwrap()).unwrap(),
        json!({"entries":[{"name":"🦀.rs","relativePath":"src/🦀.rs","directory":false}],"truncated":false})
    );
    let mut session = Session::default();
    let doc = workspace.open(&id, "src/🦀.rs", &mut session).unwrap();
    let path = file.canonicalize().unwrap();
    assert_eq!(
        serde_json::to_value(doc).unwrap(),
        json!({"path":path,"text":"α\r\n"})
    );
    let path = path.to_str().unwrap();
    session.save(path, "α\r\n", "β".into()).unwrap();
    assert_eq!(fs::read(&file).unwrap(), "β".as_bytes());
    let revision = session.list_history(path).unwrap().remove(0);
    assert_eq!(session.read_history(path, &revision.id).unwrap(), "α\r\n");
}

#[test]
fn cancellation_and_failed_selection_preserve_scope_and_reselection_revokes_it() {
    let (temp, root, mut workspace, id) = fixture();
    fs::write(root.join("a"), "one").unwrap();
    assert!(workspace.select(None).unwrap().is_none());
    assert!(workspace.select(Some(root.join("a"))).is_err());
    assert_eq!(names(&workspace, &id, ""), ["a"]);
    let second = temp.path().canonicalize().unwrap().join("second");
    fs::create_dir(&second).unwrap();
    fs::write(second.join("a"), "two").unwrap();
    let next = workspace.select(Some(second)).unwrap().unwrap();
    assert_ne!(next.id, id);
    assert!(workspace.list(&id, "").is_err());
    assert!(workspace.open(&id, "a", &mut Session::default()).is_err());
    assert_eq!(names(&workspace, &next.id, ""), ["a"]);
}

#[test]
fn rejected_requests_do_not_disturb_the_previous_document_or_history() {
    let (temp, root, workspace, id) = fixture();
    let previous = temp.path().join("previous");
    fs::write(&previous, "first").unwrap();
    let mut session = Session::default();
    session.open(Some(previous.clone())).unwrap();
    let prior = previous.canonicalize().unwrap();
    let path = prior.to_str().unwrap();
    session.save(path, "first", "active".into()).unwrap();
    fs::write(root.join("bad"), [0xff]).unwrap();
    fs::create_dir(root.join("dir")).unwrap();
    fs::write(root.join("valid"), "valid").unwrap();
    for relative in [
        "",
        "bad",
        "dir",
        "missing",
        "../previous",
        "dir/../../previous",
        "dir/../valid",
        "./valid",
        "/valid",
        "dir//file",
        "dir/",
        "C:/valid",
        "dir\\file",
        "valid:stream",
        "valid\0",
        path,
    ] {
        assert!(
            workspace.open(&id, relative, &mut session).is_err(),
            "{relative}"
        );
    }
    let missing = workspace.open(&id, "missing", &mut session).err().unwrap();
    assert!(missing.to_string().contains("moved or was deleted"));
    for relative in ["..", "./dir", "dir/", "dir/..", "dir//dir", "/dir", "valid"] {
        assert!(workspace.list(&id, relative).is_err(), "{relative}");
    }
    assert_eq!(session.list_history(path).unwrap().len(), 1);
    session.save(path, "active", "still active".into()).unwrap();
}

#[test]
fn truncation_requires_an_extra_visible_entry_or_the_inspection_limit() {
    let (_temp, root, workspace, id) = fixture();
    for i in 0..MAX_ENTRIES {
        fs::write(root.join(i.to_string()), "").unwrap();
    }
    fs::write(root.join(".env"), "").unwrap();
    assert!(!workspace.list(&id, "").unwrap().truncated);
    fs::write(root.join("more"), "").unwrap();
    let page = workspace.list(&id, "").unwrap();
    assert!(page.truncated);
    assert_eq!(page.entries.len(), MAX_ENTRIES);
}

#[cfg(unix)]
#[test]
fn links_are_neither_listed_nor_opened_and_linked_ignore_rules_fail_closed() {
    use std::os::unix::fs::symlink;
    let (temp, root, mut workspace, id) = fixture();
    let sibling = temp.path().join("sibling");
    fs::create_dir(&sibling).unwrap();
    fs::write(sibling.join("example"), "outside").unwrap();
    symlink(&sibling, root.join("alias")).unwrap();
    symlink(sibling.join("example"), root.join("file")).unwrap();
    fs::hard_link(sibling.join("example"), root.join("hard")).unwrap();
    fs::write(root.join("visible"), "text").unwrap();
    symlink(root.join("visible"), root.join("internal")).unwrap();
    assert!(workspace.select(Some(root.join("alias"))).is_err());
    assert!(workspace.list(&id, "alias").is_err());
    assert_eq!(names(&workspace, &id, ""), ["visible"]);
    for name in ["alias/example", "hard", "file", "internal"] {
        assert!(workspace.open(&id, name, &mut Session::default()).is_err());
    }
    symlink(sibling.join("example"), root.join(".gitignore")).unwrap();
    assert!(workspace.list(&id, "").is_err());
    assert!(
        workspace
            .open(&id, "visible", &mut Session::default())
            .is_err()
    );
}

#[cfg(unix)]
#[test]
fn replacing_the_granted_directory_does_not_transfer_access() {
    let (temp, root, workspace, id) = fixture();
    fs::rename(&root, temp.path().join("moved")).unwrap();
    let missing = workspace.list(&id, "").err().unwrap();
    assert!(missing.to_string().contains("Choose the folder again"));
    fs::create_dir(&root).unwrap();
    fs::write(root.join("example"), "new").unwrap();
    let replaced = workspace.list(&id, "").err().unwrap();
    assert!(replaced.to_string().contains("Choose the folder again"));
    assert!(
        workspace
            .open(&id, "example", &mut Session::default())
            .is_err()
    );
}

mod filtering;

#[cfg(unix)]
#[test]
fn selecting_a_directory_through_a_link_preserves_the_previous_grant() {
    let (_temp, root, mut workspace, id) = fixture();
    fs::create_dir_all(root.join("a/subdir")).unwrap();
    std::os::unix::fs::symlink(root.join("a"), root.join("link")).unwrap();
    assert!(workspace.select(Some(root.join("link/subdir"))).is_err());
    assert_eq!(names(&workspace, &id, ""), ["a"]);
}

#[cfg(target_os = "macos")]
#[test]
fn macos_temporary_aliases_preserve_scope_and_reject_additional_links() {
    use std::{os::unix::fs::symlink, path::Path};
    for base in [PathBuf::from("/tmp"), std::env::temp_dir()] {
        let temp = tempfile::tempdir_in(&base).unwrap();
        let physical = temp.path().canonicalize().unwrap();
        let alias = match physical.strip_prefix("/private/var") {
            Ok(rest) => Path::new("/var").join(rest),
            Err(_) => temp.path().to_owned(),
        };
        let root = alias.join("project");
        fs::create_dir_all(root.join("src/inner")).unwrap();
        fs::write(root.join("src/inner/code.ts"), "example").unwrap();
        symlink(root.join("src"), root.join("alias")).unwrap();
        let mut workspace = Workspace::default();
        let grant = workspace.select(Some(root.clone())).unwrap().unwrap();
        assert!(workspace.select(Some(root.join("alias/inner"))).is_err());
        assert!(workspace.list(&grant.id, "alias/inner").is_err());
        for _ in 0..3 {
            assert_eq!(names(&workspace, &grant.id, "src/inner"), ["code.ts"]);
            assert_eq!(names(&workspace, &grant.id, "src"), ["inner"]);
            assert_eq!(names(&workspace, &grant.id, ""), ["src"]);
        }
        let doc = workspace
            .open(&grant.id, "src/inner/code.ts", &mut Session::default())
            .unwrap();
        assert_eq!(
            serde_json::to_value(doc).unwrap()["path"],
            json!(physical.join("project/src/inner/code.ts"))
        );
    }
}

mod atlas_api;
mod attachment;
mod glimpseignore;
mod imports;
mod overview;
mod peek;
mod reload;
