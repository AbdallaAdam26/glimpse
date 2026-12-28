use super::*;
use std::fs;
use tempfile::tempdir;

#[test]
fn files_bytes_and_deadline_mark_partial_including_failed_reads() {
    let dir = tempdir().unwrap();
    let path = dir.path();
    let root = Root::new(path).unwrap();
    fs::write(path.join("a"), "absent").unwrap();
    fs::write(path.join("b"), "match").unwrap();
    let run = |files, bytes, time| {
        Results::collect(
            &root,
            "match",
            Budget {
                files,
                bytes,
                deadline: Instant::now() + Duration::from_secs(time),
            },
        )
        .unwrap()
    };
    for results in [run(1, 11, 5), run(2, 10, 5), run(2, 11, 0)] {
        assert!(results.partial);
        assert_eq!(results.len(), 0);
    }
    let exact = run(2, 11, 5);
    assert!(!exact.partial);
    assert_eq!(exact.len(), 1);
    fs::write(path.join("a"), b"\0match").unwrap();
    assert_eq!(run(2, 10, 5).len(), 0);
    fs::write(path.join("a"), [0xff]).unwrap();
    fs::write(path.join("big"), "match".repeat(110_000)).unwrap();
    let skipped = Results::search(&root, "match").unwrap();
    assert!(skipped.partial);
    assert_eq!(skipped.len(), 1);
}

#[test]
fn result_limit_counts_lines_and_never_splits_a_match() {
    let dir = tempdir().unwrap();
    let root = Root::new(dir.path()).unwrap();
    let file = dir.path().join("lines");
    for extra in [0, 1] {
        fs::write(&file, "a.a.a\r\n".repeat(MAX_RESULTS + extra)).unwrap();
        let found = Results::search(&root, "a.a").unwrap();
        assert_eq!(found.partial, extra == 1);
        assert_eq!(found.len(), MAX_RESULTS);
        assert_eq!(found.hits.last().unwrap().row, MAX_RESULTS - 1);
        assert_eq!(found._identities.len(), 1);
    }
}
