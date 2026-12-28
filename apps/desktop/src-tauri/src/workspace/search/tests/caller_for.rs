use super::*;

fn options(target: &str) -> Options {
    Options {
        caller_for: Some(target.into()),
        ..Options::default()
    }
}

fn paths(root: &Root, target: &str) -> Vec<String> {
    let result = run(root, "run", options(target), || Ok(())).unwrap();
    assert!(!result.truncated);
    assert_eq!(result.skipped, 0);
    result
        .matches
        .into_iter()
        .map(|hit| hit.relative_path)
        .collect()
}

#[test]
fn scripts_include_cross_directory_sources_and_exclude_declarations_and_self() {
    let (_temp, path, root) = fixture();
    fs::create_dir(path.join("lib")).unwrap();
    let target = "lib/helper.ts";
    let eligible = [
        "a.JS",
        "b.jsx",
        "c.ts",
        "d.TSX",
        "e.mjs",
        "f.cjs",
        "g.mts",
        "lib/h.cts",
        "lib/例.d.tsx",
    ];
    let other = [
        target,
        "index.d.ts",
        "lib/api.D.MTS",
        "types.d.cts",
        "run.py",
        "run.rs",
        "run.md",
    ];
    for file in eligible.into_iter().chain(other) {
        fs::write(path.join(file), "run").unwrap();
    }
    assert_eq!(paths(&root, target), eligible);
    let all = run(&root, "run", Options::default(), || Ok(())).unwrap();
    assert_eq!(all.matches.len(), eligible.len() + other.len());
    assert!(all.matches.iter().all(|hit| hit.matched.is_none()));
    let mut filtered = options(target);
    filtered.path_contains = "lib/h".into();
    let result = run(&root, "run", filtered, || Ok(())).unwrap();
    assert_eq!(result.matches.len(), 1);
    assert_eq!(result.matches[0].relative_path, "lib/h.cts");
}

#[test]
fn python_and_rust_match_only_distinct_eligible_siblings() {
    let (_temp, path, root) = fixture();
    for folder in ["", "src", "src/sub"] {
        let dir = path.join(folder);
        fs::create_dir_all(&dir).unwrap();
        for name in [
            "helper.py",
            "other file.py",
            "a.pyi",
            "helper.rs",
            "main.rs",
            "lib.rs",
            "mod.rs",
            "other.rs",
        ] {
            fs::write(dir.join(name), "run").unwrap();
        }
    }
    assert_eq!(paths(&root, "helper.py"), ["other file.py"]);
    assert_eq!(paths(&root, "src/helper.py"), ["src/other file.py"]);
    assert_eq!(
        paths(&root, "src/helper.rs"),
        ["src/lib.rs", "src/main.rs", "src/mod.rs"]
    );
    assert_eq!(paths(&root, "main.rs"), ["lib.rs", "mod.rs"]);
    assert!(paths(&root, "mod.rs").is_empty());
    for stem in ["bad-name", "例", &"a".repeat(101)] {
        assert!(paths(&root, &format!("{stem}.rs")).is_empty());
    }
}

#[test]
fn unrelated_files_cannot_exhaust_caller_slots_bytes_or_hits() {
    let (_temp, path, root) = fixture();
    fs::create_dir(path.join("other")).unwrap();
    for i in 0..1025 {
        let file = fs::File::create(path.join(format!("other/{i}.py"))).unwrap();
        if i < 33 {
            file.set_len(PEEK_LIMIT).unwrap();
        }
    }
    fs::write(path.join("helper.py"), "run\n".repeat(201)).unwrap();
    fs::write(path.join("ignored.py"), "run").unwrap();
    fs::write(path.join("excluded.py"), "run").unwrap();
    fs::write(path.join(".gitignore"), "ignored.py").unwrap();
    fs::write(path.join(".glimpseignore"), "excluded.py").unwrap();
    fs::write(path.join("z.py"), "run").unwrap();
    #[cfg(unix)]
    std::os::unix::fs::symlink(path.join("z.py"), path.join("link.py")).unwrap();
    assert_eq!(paths(&root, "helper.py"), ["z.py"]);
    fs::write(path.join("z.py"), "run\n".repeat(201)).unwrap();
    let result = run(&root, "run", options("helper.py"), || Ok(())).unwrap();
    assert!(result.truncated);
    assert_eq!(result.matches.len(), MAX_HITS);
}

#[test]
fn rejects_invalid_targets_before_scanning_and_keeps_grant_checks() {
    let (_temp, _, root) = fixture();
    for target in [
        "",
        "../helper.ts",
        "src//a.py",
        "/main.rs",
        "a\\b.ts",
        "bad.md",
        ".env",
    ] {
        assert!(run(&root, "run", options(target), || panic!()).is_err());
    }
    assert!(
        run(&root, "run", options("helper.ts"), || Err(
            io::Error::other("stale")
        ))
        .is_err()
    );
}
