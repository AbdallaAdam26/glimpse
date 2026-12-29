use super::*;

#[test]
fn validates_filter_before_scan_and_preserves_whitespace_and_unicode() {
    let (_temp, path, root) = fixture();
    let full = "🦀".repeat(32);
    for invalid in ["x\n", "a\rb", "\0", &format!("{full}x")] {
        assert!(run(&root, "run", invalid, false, || panic!()).is_err());
    }
    fs::write(path.join(format!("a {full}.rs")), "fn run() {}").unwrap();
    fs::write(path.join("other.ts"), "function run() {}").unwrap();
    for (filter, count) in [("", 2), (" ", 1), ("  ", 0), (full.as_str(), 1)] {
        let result = run(&root, "run", filter, false, || Ok(())).unwrap();
        assert_eq!(result.files.len(), count);
        assert!(!result.truncated);
    }
}

#[test]
fn matches_literal_relative_paths_without_relaxing_source_eligibility() {
    let (_temp, path, root) = fixture();
    fs::create_dir_all(path.join("src/deep")).unwrap();
    for file in [
        "src/deep/a.RS",
        "src/hidden.ts",
        "src/skip.py",
        "src/other.txt",
        "src/secret.rs",
        "other.rs",
    ] {
        fs::write(path.join(file), "run").unwrap();
    }
    fs::write(path.join("src/b.js"), "Run").unwrap();
    fs::write(path.join("src/.gitignore"), "hidden.ts").unwrap();
    fs::write(path.join(".glimpseignore"), "src/skip.py").unwrap();
    fs::write(path.join("bad.py"), [0xff]).unwrap();
    #[cfg(unix)]
    std::os::unix::fs::symlink(path.join("other.rs"), path.join("src/link.rs")).unwrap();
    for filter in ["src/", "ep/a.", ".RS"] {
        let result = run(&root, "run", filter, false, || Ok(())).unwrap();
        assert_eq!(
            json!(result),
            json!({
                "files":[{"relativePath":"src/deep/a.RS","text":"run"}],
                "skipped":0, "truncated":false
            })
        );
    }
    for filter in ["SRC/", "*.rs", "src/../", "project/", "src\\deep", "[a]"] {
        assert!(
            run(&root, "run", filter, false, || Ok(()))
                .unwrap()
                .files
                .is_empty()
        );
    }
    assert_eq!(
        run(&root, "run", ".py", false, || Ok(())).unwrap().skipped,
        1
    );
}

#[test]
fn applies_path_before_candidate_and_read_caps_and_preserves_partial_results() {
    let (_temp, path, root) = fixture();
    for i in 0..1025 {
        fs::File::create(path.join(format!("{i:04}.py"))).unwrap();
    }
    for i in 0..68 {
        fs::File::create(path.join(format!("{i:02}.js")))
            .unwrap()
            .set_len(FILE_LIMIT)
            .unwrap();
    }
    fs::create_dir(path.join("z")).unwrap();
    for i in 0..25 {
        fs::write(path.join(format!("z/{i:02}.ts")), "run").unwrap();
    }
    let exact = run(&root, "run", "z/24", false, || Ok(())).unwrap();
    assert_eq!(exact.files.len(), 1);
    assert_eq!(exact.files[0].relative_path, "z/24.ts");
    assert!(!exact.truncated);
    assert_eq!(exact.skipped, 0);
    let partial = run(&root, "run", "z/", false, || Ok(())).unwrap();
    assert_eq!(partial.files.len(), 24);
    assert!(partial.truncated);
    assert_eq!(partial.skipped, 0);
    let capped = run(&root, "run", ".py", false, || Ok(())).unwrap();
    assert!(capped.truncated && capped.files.is_empty());
    assert_eq!(capped.skipped, 0);
    let bytes = run(&root, "run", ".js", false, || Ok(())).unwrap();
    assert!(bytes.truncated && bytes.files.is_empty());
    assert_eq!(bytes.skipped, 67);
}
