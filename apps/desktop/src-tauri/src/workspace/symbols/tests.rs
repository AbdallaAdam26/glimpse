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

#[test]
fn literal_prefilter_preserves_complete_snapshots_and_validates_before_scanning() {
    let (_temp, path, root) = fixture();
    let query = "🦀".repeat(32);
    for invalid in ["", "x\n", "a\rb", "\0", &format!("{query}x")] {
        assert!(run(&root, invalid, "", false, || panic!()).is_err());
    }
    fs::create_dir(path.join("src")).unwrap();
    let text = format!("// A.* {query}\r\nfunction f() {{}}\r");
    fs::write(path.join("src/例.TS"), &text).unwrap();
    fs::write(path.join("other.py"), "a.* Ax").unwrap();
    for pattern in ["A.*", &query] {
        assert_eq!(
            json!(run(&root, pattern, "", false, || Ok(())).unwrap()),
            json!({
                "files":[{"relativePath":"src/例.TS","text":text}],
                "truncated": false, "skipped": 0
            })
        );
    }
}

#[test]
fn filters_extensions_rules_and_links_and_counts_only_failed_candidates() {
    let (temp, path, root) = fixture();
    let extensions = [
        "cjs", "cts", "js", "jsx", "mjs", "mts", "py", "pyi", "ts", "tsx",
    ];
    for ext in extensions {
        fs::write(path.join(format!("source.{ext}")), "needle").unwrap();
    }
    fs::write(path.join(".gitignore"), "ignore.py\n").unwrap();
    fs::write(path.join(".glimpseignore"), "omit.ts\n").unwrap();
    for name in [
        "ignore.py",
        "omit.ts",
        "secret.js",
        "skip.js.txt",
        "noextension",
    ] {
        fs::write(path.join(name), "needle").unwrap();
    }
    fs::write(path.join("invalid.txt"), [0xff]).unwrap();
    fs::write(path.join("binary.js"), b"needle\0").unwrap();
    fs::write(path.join("invalid.py"), [0xff]).unwrap();
    fs::write(path.join("oversize.ts"), "x".repeat(250_001)).unwrap();
    let outside = temp.path().join("outside");
    fs::write(&outside, "needle").unwrap();
    fs::hard_link(&outside, path.join("hard.ts")).unwrap();
    #[cfg(unix)]
    std::os::unix::fs::symlink(&outside, path.join("link.ts")).unwrap();
    let result = run(&root, "needle", "", false, || Ok(())).unwrap();
    assert_eq!(result.skipped, 3);
    assert!(!result.truncated);
    assert_eq!(
        result
            .files
            .into_iter()
            .map(|f| f.relative_path)
            .collect::<Vec<_>>(),
        extensions.map(|ext| format!("source.{ext}"))
    );
}

#[test]
fn rust_candidates_share_path_and_byte_guards_without_enabling_imports() {
    let (_temp, path, root) = fixture();
    fs::create_dir(path.join("src")).unwrap();
    fs::write(path.join(".gitignore"), "ignored.rs\n").unwrap();
    fs::write(path.join(".glimpseignore"), "src/omit.RS\n").unwrap();
    for name in [
        "ignored.rs",
        "src/omit.RS",
        ".rs",
        "backup.rs.txt",
        "secret.rs",
    ] {
        fs::write(path.join(name), "needle").unwrap();
    }
    #[cfg(unix)]
    for name in ["bad\\name.rs", "bad\nname.rs"] {
        fs::write(path.join(name), "needle").unwrap();
    }
    let text = "pub fn needle() {}\r\n";
    for name in ["lib.rs", "src/main.Rs", "src/例.RS"] {
        assert!(!imports::supported(name));
        fs::write(path.join(name), text).unwrap();
    }
    fs::write(path.join("case.rs"), "fn Needle() {}").unwrap();
    fs::write(path.join("large.rS"), "needle".repeat(41_667)).unwrap();
    let result = run(&root, "needle", "", false, || Ok(())).unwrap();
    assert_eq!(result.skipped, 1);
    assert!(!result.truncated);
    assert_eq!(
        json!(result.files),
        json!([
            {"relativePath":"lib.rs","text":text},
            {"relativePath":"src/main.Rs","text":text},
            {"relativePath":"src/例.RS","text":text}
        ])
    );
}

#[test]
fn only_an_extra_matching_file_truncates_at_24() {
    let (_temp, path, root) = fixture();
    for i in 0..24 {
        fs::write(path.join(format!("{i:02}.py")), "match").unwrap();
    }
    fs::write(path.join("z.rs"), "absent").unwrap();
    let exact = run(&root, "match", "", false, || Ok(())).unwrap();
    assert_eq!(exact.files.len(), 24);
    assert!(!exact.truncated);
    fs::write(path.join("z.rs"), "match").unwrap();
    let over = run(&root, "match", "", false, || Ok(())).unwrap();
    assert!(over.truncated);
    assert_eq!(over.files.len(), 24);
    assert_eq!(over.files.last().unwrap().relative_path, "23.py");
}

#[test]
fn aggregate_counts_utf8_bytes_without_cutting_a_file() {
    let (_temp, path, root) = fixture();
    for i in 0..8 {
        fs::write(path.join(format!("{i}.js")), "é".repeat(125_000)).unwrap();
    }
    fs::write(path.join("8.py"), "é".repeat(48_576)).unwrap();
    let exact = run(&root, "é", "", false, || Ok(())).unwrap();
    assert!(!exact.truncated);
    assert_eq!(
        exact.files.iter().map(|f| f.text.len()).sum::<usize>(),
        2_097_152
    );
    fs::write(path.join("8.py"), format!("é{}", "x".repeat(97_151))).unwrap();
    let over = run(&root, "é", "", false, || Ok(())).unwrap();
    assert!(over.truncated);
    assert_eq!(over.files.len(), 8);
    assert_eq!(over.skipped, 0);
}

#[test]
fn nonmatching_sources_use_the_16_mib_scan_budget() {
    let (_temp, path, root) = fixture();
    let block = "a".repeat(250_000);
    for i in 0..67 {
        fs::write(path.join(format!("{i:02}.ts")), &block).unwrap();
    }
    fs::write(path.join("end.py"), format!("x{}", "a".repeat(27_215))).unwrap();
    let exact = run(&root, "x", "", false, || Ok(())).unwrap();
    assert_eq!(exact.files.len(), 1);
    assert!(!exact.truncated);
    fs::write(path.join("last.js"), "x").unwrap();
    let over = run(&root, "x", "", false, || Ok(())).unwrap();
    assert!(over.truncated);
    assert_eq!(over.files.len(), 1);
    assert_eq!(over.skipped, 0);
}

mod ignore_case;
mod path_filter;
