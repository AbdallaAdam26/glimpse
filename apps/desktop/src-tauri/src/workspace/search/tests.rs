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
fn literal_first_hit_per_line_uses_utf16_and_all_three_line_endings() {
    let (_temp, path, root) = fixture();
    fs::create_dir(path.join("src")).unwrap();
    fs::write(
        path.join("src/🦀.ts"),
        "A.*\r\n\t🦀e\u{301}a.* a.*\r\ra.*\na123\n<x>a.*</x>\r\n",
    )
    .unwrap();
    let result = run(&root, "a.*", Options::default(), || Ok(())).unwrap();
    assert_eq!(
        serde_json::to_value(result).unwrap(),
        json!({
            "matches":[
                {"relativePath":"src/🦀.ts","line":2,"column":6,"preview":"\t🦀e\u{301}a.* a.*"},
                {"relativePath":"src/🦀.ts","line":4,"column":1,"preview":"a.*"},
                {"relativePath":"src/🦀.ts","line":6,"column":4,"preview":"<x>a.*</x>"}
            ],"truncated":false,"skipped":0
        })
    );
}

#[test]
fn validates_bytes_without_trimming_and_clips_only_around_complete_matches() {
    let (_temp, path, root) = fixture();
    let query = "🦀".repeat(32);
    for invalid in ["", "x\n", "\ry", "a\0b", &format!("{query}x")] {
        assert!(run(&root, invalid, Options::default(), || panic!()).is_err());
    }
    let side = "界".repeat(210);
    fs::write(
        path.join("long"),
        format!("{query}{side}\n{side}{query}{side}\n{side}{query}\n  "),
    )
    .unwrap();
    let result = run(&root, &query, Options::default(), || Ok(())).unwrap();
    assert_eq!(result.matches.len(), 3);
    for hit in result.matches {
        assert!(hit.preview.len() <= PREVIEW_BYTES && hit.preview.contains(&query));
    }
    assert_eq!(
        run(&root, "  ", Options::default(), || Ok(()))
            .unwrap()
            .matches[0]
            .line,
        4
    );
}

#[test]
fn filters_exclusions_and_counts_binary_oversized_and_invalid_candidates() {
    let (_temp, path, root) = fixture();
    for dir in ["src", "node_modules", "dist", "ignored"] {
        fs::create_dir(path.join(dir)).unwrap();
        fs::write(path.join(dir).join("a"), "needle").unwrap();
    }
    fs::write(path.join(".gitignore"), "ignored/\n").unwrap();
    fs::write(path.join("src/.gitignore"), "reject\n").unwrap();
    for name in ["src/reject", ".env", "credentials.json", "private.pem"] {
        fs::write(path.join(name), "needle").unwrap();
    }
    fs::write(path.join("bad"), b"needle\xff").unwrap();
    fs::write(path.join("binary"), b"needle\0").unwrap();
    fs::File::create(path.join("large"))
        .unwrap()
        .set_len(PEEK_LIMIT + 1)
        .unwrap();
    let result = run(&root, "needle", Options::default(), || Ok(())).unwrap();
    assert_eq!(result.matches.len(), 1);
    assert_eq!(result.matches[0].relative_path, "src/a");
    assert_eq!(result.skipped, 3);
    assert!(!result.truncated);
}

#[test]
fn hit_and_byte_caps_distinguish_complete_from_partial_results() {
    let (_temp, path, root) = fixture();
    let file = path.join("a");
    fs::write(&file, "x\n".repeat(200)).unwrap();
    let exact = run(&root, "x", Options::default(), || Ok(())).unwrap();
    assert_eq!(exact.matches.len(), 200);
    assert!(!exact.truncated);
    fs::write(&file, "x\n".repeat(201)).unwrap();
    let extra = run(&root, "x", Options::default(), || Ok(())).unwrap();
    assert_eq!(extra.matches.len(), 200);
    assert!(extra.truncated);
    fs::write(&file, b"\xffxx").unwrap();
    fs::write(path.join("b"), "x").unwrap();
    let limited = |bytes, deadline| {
        search(
            &root,
            &Matcher::Literal("x"),
            scan::filtered_candidates(&root, || Ok(()), |_| true).unwrap(),
            || Ok(()),
            deadline,
            bytes,
        )
        .unwrap()
    };
    let deadline = Instant::now() + Duration::from_secs(2);
    let result = limited(3, deadline);
    assert!(result.truncated && result.matches.is_empty());
    assert_eq!(result.skipped, 1);
    let result = limited(4, deadline);
    assert!(!result.truncated && result.matches.len() == 1);
    assert!(limited(4, Instant::now()).truncated);
}

#[cfg(unix)]
#[test]
fn verifies_candidates_again_after_enumeration_and_rejects_replaced_root() {
    use std::os::unix::fs::symlink;
    let (temp, path, root) = fixture();
    let outside = temp.path().join("outside");
    fs::write(&outside, "needle").unwrap();
    for name in ["swap", "ignore"] {
        fs::write(path.join(name), "needle").unwrap();
    }
    fs::create_dir(path.join("unsafe")).unwrap();
    symlink(&outside, path.join("unsafe/.gitignore")).unwrap();
    fs::write(path.join("unsafe/a"), "needle").unwrap();
    symlink(&outside, path.join("link")).unwrap();
    fs::hard_link(&outside, path.join("hard")).unwrap();
    let candidates = scan::filtered_candidates(&root, || Ok(()), |_| true).unwrap();
    assert_eq!(candidates.files, ["ignore", "swap"]);
    fs::rename(path.join("swap"), path.join("moved")).unwrap();
    symlink(&outside, path.join("swap")).unwrap();
    fs::write(path.join(".gitignore"), "ignore\n").unwrap();
    let result = search(
        &root,
        &Matcher::Literal("needle"),
        candidates,
        || Ok(()),
        Instant::now() + Duration::from_secs(2),
        MAX_BYTES,
    )
    .unwrap();
    assert!(result.matches.is_empty());
    assert_eq!(result.skipped, 3);
    let candidates = scan::filtered_candidates(&root, || Ok(()), |_| true).unwrap();
    fs::rename(&path, temp.path().join("old")).unwrap();
    fs::create_dir(&path).unwrap();
    assert!(
        search(
            &root,
            &Matcher::Literal("needle"),
            candidates,
            || Ok(()),
            Instant::now() + Duration::from_secs(2),
            MAX_BYTES
        )
        .is_err()
    );
}

#[test]
fn search_file_cap_marks_partial_and_preserves_found_matches() {
    let (_temp, path, root) = fixture();
    for index in 0..1025 {
        fs::write(path.join(format!("{index:04}.ts")), "text").unwrap();
    }
    let candidates = scan::filtered_candidates(&root, || Ok(()), |_| true).unwrap();
    assert_eq!(candidates.files.len(), 1024);
    assert!(candidates.truncated);
    let result = search(
        &root,
        &Matcher::Literal("text"),
        candidates,
        || Ok(()),
        Instant::now() + Duration::from_secs(2),
        4,
    )
    .unwrap();
    assert_eq!(result.matches.len(), 1);
    assert!(result.truncated);
}

#[test]
fn grant_revoked_before_return_discards_collected_hits() {
    let (_temp, path, root) = fixture();
    fs::write(path.join("a.ts"), "found").unwrap();
    let candidates = scan::filtered_candidates(&root, || Ok(()), |_| true).unwrap();
    let started = std::cell::Cell::new(false);
    let result = search(
        &root,
        &Matcher::Literal("found"),
        candidates,
        || {
            if started.replace(true) {
                return Err(io::Error::other("Grant changed"));
            }
            Ok(())
        },
        Instant::now() + Duration::from_secs(2),
        MAX_BYTES,
    );
    assert!(result.is_err());
}

mod caller_for;
mod options;
mod path_filter;
