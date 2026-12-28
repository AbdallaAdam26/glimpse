use super::*;
use std::path::Path;

#[track_caller]
fn reject_change(change: impl FnOnce(&Path)) {
    let c = Case::new();
    let mut read = false;
    let result = c.workspace.read_sibling(
        &c.id,
        &c.path,
        OTHER,
        &c.session,
        PEEK_LIMIT,
        |file, limit| {
            let text = read_text(file, limit).unwrap();
            assert_eq!(text, "other");
            change(&c.root);
            read = true;
            Ok(text)
        },
    );
    assert!(read);
    assert!(result.is_err());
}

#[test]
fn replacing_either_file_after_read_rejects_identical_bytes() {
    for name in ["main.py", OTHER] {
        reject_change(|root| {
            let path = root.join(name);
            let original = root.join("original");
            fs::rename(&path, &original).unwrap();
            fs::copy(original, path).unwrap();
        });
    }
}

#[test]
fn newly_excluded_active_or_target_rejects_snapshot() {
    for (rules, pattern) in [
        (".glimpseignore", "main.py"),
        ("docs/.gitignore", "other.md"),
    ] {
        reject_change(|root| fs::write(root.join(rules), pattern).unwrap());
    }
}

#[cfg(unix)]
#[test]
fn new_link_to_original_target_rejects_snapshot() {
    reject_change(|root| {
        let path = root.join(OTHER);
        let original = root.join("original");
        fs::rename(&path, &original).unwrap();
        std::os::unix::fs::symlink(original, path).unwrap();
    });
}
