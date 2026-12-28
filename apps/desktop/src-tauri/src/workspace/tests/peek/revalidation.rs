use super::*;
use std::path::Path;

const TARGET: &str = "lib/helper.ts";

#[track_caller]
fn reject_change(change: impl FnOnce(&Path)) {
    let (_temp, root, workspace, id) = fixture();
    fs::create_dir(root.join("lib")).unwrap();
    fs::write(root.join(TARGET), "snapshot\r\n").unwrap();
    let mut read = false;
    let result = workspace.peek_with(&id, TARGET, |file, limit| {
        assert_eq!(limit, 512 * 1024);
        let text = read_text(file, limit).unwrap();
        assert_eq!(text, "snapshot\r\n");
        change(&root);
        read = true;
        Ok(text)
    });
    assert!(read);
    assert!(result.is_err());
}

#[test]
fn rejects_replacement_with_identical_text() {
    reject_change(|root| {
        let target = root.join(TARGET);
        let original = root.join("previous.ts");
        fs::rename(&target, &original).unwrap();
        fs::copy(original, target).unwrap();
    });
}

#[test]
fn rejects_new_root_and_nested_exclusions() {
    for (rules, pattern) in [(".glimpseignore", TARGET), ("lib/.gitignore", "*.ts")] {
        reject_change(|root| fs::write(root.join(rules), pattern).unwrap());
    }
}

#[test]
#[cfg(unix)]
fn rejects_replaced_root_even_when_the_original_file_returns_to_the_same_path() {
    reject_change(|root| {
        let previous = root.with_file_name("previous");
        fs::rename(root, &previous).unwrap();
        fs::create_dir(root).unwrap();
        fs::rename(previous.join("lib"), root.join("lib")).unwrap();
    });
}

#[cfg(unix)]
#[test]
fn rejects_linked_parent_even_when_it_leads_to_the_original_file() {
    reject_change(|root| {
        let parent = root.join("lib");
        let moved = root.join("moved");
        fs::rename(&parent, &moved).unwrap();
        std::os::unix::fs::symlink(moved, parent).unwrap();
    });
}
