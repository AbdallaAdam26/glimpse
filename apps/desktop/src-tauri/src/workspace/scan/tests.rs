use super::*;
use serde_json::json;
use std::{fs, path::PathBuf};
use tempfile::{TempDir, tempdir};

fn fixture() -> (TempDir, PathBuf, Root) {
    let temp = tempdir().unwrap();
    let path = temp.path().canonicalize().unwrap().join("project");
    fs::create_dir(&path).unwrap();
    let (root, _) = Root::new(path.clone()).unwrap();
    (temp, path, root)
}

fn limited(root: &Root, mut budget: Budget) -> Files {
    let mut result = Files::default();
    budget
        .visit(&root.resolve("").unwrap(), &|| Ok(()), &mut result)
        .unwrap();
    result
}

#[test]
fn nested_paths_use_inherited_rules_without_leaking_between_siblings() {
    let (_temp, path, root) = fixture();
    for dir in [
        "src/deep",
        "src/dist",
        "src/ignored",
        "lib",
        ".hidden",
        "node_modules",
    ] {
        fs::create_dir_all(path.join(dir)).unwrap();
        fs::write(path.join(dir).join("main.ts"), "text").unwrap();
    }
    fs::write(path.join(".gitignore"), "ignored/\n*.tmp\n").unwrap();
    fs::write(path.join("src/.gitignore"), "main.ts\n!allow.tmp\n").unwrap();
    for file in [
        "src/deep/allow.tmp",
        "src/deep/deny.tmp",
        "src/deep/🦀.rs",
        "src/.env",
        "src/credentials.json",
        "lib/deny.tmp",
        "private_key.txt",
    ] {
        fs::write(path.join(file), "").unwrap();
    }
    fs::write(path.join("binary.bin"), [0xff, 0]).unwrap();
    let result = collect(&root, || Ok(())).unwrap();
    assert_eq!(
        serde_json::to_value(result).unwrap(),
        json!({
            "files":[".gitignore","binary.bin","lib/main.ts","src/.gitignore","src/deep/allow.tmp","src/deep/🦀.rs"],
            "truncated":false
        })
    );
    fs::write(path.join(".gitignore"), "src/\nlib/\n").unwrap();
    assert_eq!(
        collect(&root, || Ok(())).unwrap().files,
        [".gitignore", "binary.bin"]
    );
}

#[test]
fn output_caps_are_exact_and_count_utf8_bytes() {
    let (_temp, path, root) = fixture();
    fs::write(path.join("🦀"), "").unwrap();
    let exact = limited(
        &root,
        Budget {
            files: 1,
            bytes: 4,
            examined: 1,
            directories: 1,
            ..Budget::default()
        },
    );
    assert_eq!(exact.files, ["🦀"]);
    assert!(!exact.truncated);
    let short = limited(
        &root,
        Budget {
            bytes: 3,
            ..Budget::default()
        },
    );
    assert!(short.truncated && short.files.is_empty());
    fs::write(path.join("second"), "").unwrap();
    let result = limited(
        &root,
        Budget {
            files: 1,
            ..Budget::default()
        },
    );
    assert!(result.truncated);
    assert_eq!(result.files.len(), 1);
}

#[test]
fn filtered_out_names_still_consume_the_inspection_budget() {
    let (_temp, path, root) = fixture();
    for name in ["a.txt", "b.txt"] {
        fs::write(path.join(name), "").unwrap();
    }
    let result = limited(
        &root,
        Budget {
            examined: 1,
            include: &|relative| relative.contains(".rs"),
            ..Budget::default()
        },
    );
    assert!(result.truncated && result.files.is_empty());
}

#[test]
fn inspection_directory_and_time_limits_stop_work() {
    let (_temp, path, root) = fixture();
    fs::create_dir_all(path.join("a/b")).unwrap();
    fs::write(path.join("a/b/demo.ts"), "").unwrap();
    for budget in [
        Budget {
            directories: 2,
            ..Budget::default()
        },
        Budget {
            examined: 2,
            ..Budget::default()
        },
        Budget {
            deadline: Instant::now(),
            ..Budget::default()
        },
    ] {
        let result = limited(&root, budget);
        assert!(result.truncated && result.files.is_empty());
    }
    for i in 0..4 {
        fs::write(path.join(format!(".env.{i}")), "").unwrap();
    }
    assert!(
        limited(
            &root,
            Budget {
                examined: 3,
                ..Budget::default()
            }
        )
        .truncated
    );
}

#[cfg(unix)]
#[test]
fn skips_linked_files_cycles_and_escaped_directories_and_rejects_linked_rules() {
    use std::os::unix::fs::symlink;
    let (temp, path, root) = fixture();
    let outside = temp.path().join("outside");
    fs::write(&outside, "private").unwrap();
    fs::create_dir(path.join("src")).unwrap();
    fs::write(path.join("src/main.ts"), "").unwrap();
    symlink(&outside, path.join("src/link.ts")).unwrap();
    fs::hard_link(&outside, path.join("src/hard.ts")).unwrap();
    symlink(temp.path(), path.join("src/escape")).unwrap();
    symlink(&path, path.join("src/cycle")).unwrap();
    let files = collect(&root, || Ok(())).unwrap();
    assert_eq!(files.files, ["src/main.ts"]);
    assert!(!files.truncated);
    symlink(&outside, path.join("src/.gitignore")).unwrap();
    assert!(collect(&root, || Ok(())).is_err());
}

#[cfg(unix)]
#[test]
fn replaced_root_invalidates_the_in_flight_result() {
    let (temp, path, root) = fixture();
    fs::write(path.join("old.ts"), "").unwrap();
    let moved = temp.path().join("previous");
    let result = collect(&root, || {
        if !moved.exists() {
            fs::rename(&path, &moved)?;
            fs::create_dir(&path)?;
            fs::write(path.join("new.ts"), "")?;
        }
        Ok(())
    });
    assert!(result.is_err());
    assert!(collect(&root, || Ok(())).is_err());
}
