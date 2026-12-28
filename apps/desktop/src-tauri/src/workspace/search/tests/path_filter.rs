use super::*;

fn filter(value: &str) -> Options {
    Options {
        path_contains: value.into(),
        ..Options::default()
    }
}

#[test]
fn validates_utf8_bytes_before_traversal_and_preserves_spaces() {
    let (_temp, path, root) = fixture();
    let full = "🦀".repeat(32);
    fs::write(path.join(format!("a {full} b")), "text").unwrap();
    fs::write(path.join("other"), "text").unwrap();
    for (value, count) in [("", 2), (" ", 1), ("  ", 0), (full.as_str(), 1)] {
        let result = run(&root, "text", filter(value), || Ok(())).unwrap();
        assert_eq!(result.matches.len(), count);
        assert!(result.matches.iter().all(|hit| hit.matched.is_none()));
    }
    for invalid in ["a\rb", "\n", "a\0", &format!("{full}x")] {
        assert!(run(&root, "text", filter(invalid), || panic!()).is_err());
    }
}

#[test]
fn text_flags_leave_literal_case_sensitive_relative_paths_unchanged() {
    let (_temp, path, root) = fixture();
    fs::create_dir_all(path.join("src/deep")).unwrap();
    for file in ["src/deep/a.rs", "src/deep/b.RS", "other.rs"] {
        fs::write(path.join(file), "cat$ 🦀Cat!").unwrap();
    }
    for (value, count) in [
        ("src/", 2),
        ("SRC/", 0),
        ("ep/a.r", 1),
        (".rs", 2),
        ("*.rs", 0),
        ("[ab]", 0),
        ("../src", 0),
        ("src\\deep", 0),
        ("project/", 0),
    ] {
        let options = Options {
            ignore_case: true,
            whole_word: true,
            ..filter(value)
        };
        let result = run(&root, "cat", options, || Ok(())).unwrap();
        assert_eq!(result.matches.len(), count, "{value}");
        for hit in result.matches {
            assert!(hit.relative_path.contains(value));
            assert_eq!(hit.column, 8);
            assert_eq!(hit.matched.as_deref(), Some("Cat"));
        }
    }
}

#[test]
fn unrelated_files_do_not_take_candidate_slots_or_charge_content_budgets() {
    let (_temp, path, root) = fixture();
    for i in 0..1025 {
        let file = fs::File::create(path.join(format!("{i:04}.bin"))).unwrap();
        if i < 33 {
            file.set_len(PEEK_LIMIT).unwrap();
        }
    }
    fs::write(path.join("z.rs"), "text").unwrap();
    let found = run(&root, "text", filter(".rs"), || Ok(())).unwrap();
    assert_eq!(found.matches.len(), 1);
    assert_eq!(found.matches[0].relative_path, "z.rs");
    assert!(!found.truncated);
    assert_eq!(found.skipped, 0);
    let candidates = scan::filtered_candidates(&root, || Ok(()), |p| p.contains(".bin")).unwrap();
    assert_eq!(candidates.files.len(), 1024);
    assert!(candidates.truncated);
    let limited = run(&root, "text", filter("00"), || Ok(())).unwrap();
    assert!(limited.truncated);
    assert_eq!(limited.skipped, 32);
}

#[test]
fn filtered_search_keeps_exclusions_and_rechecks_grant_without_matches() {
    let (_temp, path, root) = fixture();
    fs::create_dir(path.join("src")).unwrap();
    for name in ["a.rs", "b.rs", "c.rs", ".env"] {
        fs::write(path.join("src").join(name), "needle").unwrap();
    }
    fs::write(path.join("src/.gitignore"), "a.rs").unwrap();
    fs::write(path.join(".glimpseignore"), "src/b.rs").unwrap();
    #[cfg(unix)]
    std::os::unix::fs::symlink(path.join("src/c.rs"), path.join("src/link.rs")).unwrap();
    let found = run(&root, "needle", filter("src/"), || Ok(())).unwrap();
    assert_eq!(found.matches.len(), 1);
    assert_eq!(found.matches[0].relative_path, "src/c.rs");
    assert!(
        run(&root, "needle", filter("missing"), || Err(
            io::Error::other("stale")
        ))
        .is_err()
    );
}
