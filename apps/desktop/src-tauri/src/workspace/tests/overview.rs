use super::*;
use crate::workspace::overview::run;

fn snapshot(workspace: &Workspace, id: &str) -> serde_json::Value {
    serde_json::to_value(run(workspace.current(id).unwrap(), || Ok(())).unwrap()).unwrap()
}

#[test]
fn overview_returns_only_relative_names_and_one_literal_root_readme() {
    let (_temp, root, workspace, id) = fixture();
    fs::create_dir(root.join("src")).unwrap();
    fs::write(root.join("src/README.md"), "nested").unwrap();
    fs::write(root.join("src/data.bin"), [0xff, 0]).unwrap();
    assert_eq!(
        snapshot(&workspace, &id),
        json!({
            "paths":["src/README.md","src/data.bin"], "readme":null, "truncated":false, "skipped":0
        })
    );
    let text = "# 🦀\r\n<script>literal</script>";
    for name in ["README", "README.txt", "README.md"] {
        fs::write(root.join(name), text).unwrap();
        assert_eq!(
            snapshot(&workspace, &id)["readme"],
            json!({"relativePath":name,"text":text})
        );
    }
}

#[test]
fn overview_enforces_byte_limit_and_never_returns_partial_text() {
    let (_temp, root, workspace, id) = fixture();
    let path = root.join("README.md");
    let full = "é".repeat(32 * 1024);
    fs::write(&path, &full).unwrap();
    assert_eq!(snapshot(&workspace, &id)["readme"]["text"], full);
    for bytes in [vec![0xff], vec![0], format!("{full}a").into_bytes()] {
        fs::write(&path, bytes).unwrap();
        let result = snapshot(&workspace, &id);
        assert!(result["readme"].is_null());
        assert_eq!(result["skipped"], 1);
        assert_eq!(result["truncated"], false);
    }
}

#[test]
fn overview_obeys_current_rules_and_counts_unreadable_subtrees() {
    let (_temp, root, workspace, id) = fixture();
    for name in ["README.md", "README.txt", ".env", "main.ts"] {
        fs::write(root.join(name), "data").unwrap();
    }
    fs::create_dir(root.join("src")).unwrap();
    fs::write(root.join("src/.gitignore"), [0xff]).unwrap();
    fs::write(root.join("src/index.ts"), "hidden").unwrap();
    fs::write(root.join(".gitignore"), "/README.md\n").unwrap();
    assert_eq!(
        snapshot(&workspace, &id)["readme"]["relativePath"],
        "README.txt"
    );
    fs::write(root.join(".glimpseignore"), "README.txt\n").unwrap();
    assert_eq!(
        snapshot(&workspace, &id),
        json!({
            "paths":[".gitignore","main.ts"], "readme":null, "truncated":false, "skipped":1
        })
    );
}

#[cfg(unix)]
#[test]
fn overview_skips_linked_readmes_and_directories() {
    use std::os::unix::fs::symlink;
    let (temp, root, workspace, id) = fixture();
    let other = temp.path().join("other");
    fs::write(&other, "outside").unwrap();
    symlink(&other, root.join("README.md")).unwrap();
    fs::hard_link(&other, root.join("README.txt")).unwrap();
    symlink(temp.path(), root.join("src")).unwrap();
    let result = snapshot(&workspace, &id);
    assert_eq!(result["paths"], json!([]));
    assert!(result["readme"].is_null());
}

#[test]
fn overview_limits_paths_and_reports_truncation() {
    let (_temp, root, workspace, id) = fixture();
    for n in 0..1025 {
        fs::File::create(root.join(format!("file{n}"))).unwrap();
    }
    let result = snapshot(&workspace, &id);
    assert_eq!(result["truncated"], true);
    assert!(result["paths"].as_array().unwrap().len() <= 1024);
}

mod package;
