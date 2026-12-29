use super::*;
use std::cell::Cell;

#[test]
fn simple_folding_matches_literals_without_changing_snapshots_or_paths() {
    let (_temp, path, root) = fixture();
    fs::create_dir(path.join("Src")).unwrap();
    let text = "// 🦀\r\nfn KΣ() {} // A.*[x] Straße\r\n";
    fs::write(path.join("Src/Exact.rs"), text).unwrap();
    fs::write(path.join("Src/other.js"), "aXYZx").unwrap();
    fs::write(path.join("Src/bad.ts"), [0xff]).unwrap();
    fs::write(path.join(".glimpseignore"), "Src/bad.ts").unwrap();
    for query in ["kς", "a.*[X]", "STRAẞE"] {
        let result = run(&root, query, "Src/", true, || Ok(())).unwrap();
        assert_eq!(
            json!(result),
            json!({
                "files":[{"relativePath":"Src/Exact.rs","text":text}],
                "truncated":false,"skipped":0
            })
        );
        assert!(
            run(&root, query, "Src/", false, || Ok(()))
                .unwrap()
                .files
                .is_empty()
        );
        assert!(
            run(&root, query, "src/", true, || Ok(()))
                .unwrap()
                .files
                .is_empty()
        );
    }
    assert!(
        run(&root, "STRASSE", "", true, || Ok(()))
            .unwrap()
            .files
            .is_empty()
    );
}

#[test]
fn folded_matches_use_the_original_query_bound_and_only_hits_use_response_slots() {
    let (_temp, path, root) = fixture();
    let query = "k".repeat(128);
    for bad in ["", "a\r", "a\n", "a\0", &format!("{query}k")] {
        assert!(run(&root, bad, "", true, || panic!()).is_err());
    }
    for i in 0..24 {
        fs::write(path.join(format!("a{i}.ts")), "unrelated").unwrap();
        fs::write(path.join(format!("b{i}.ts")), "K".repeat(128)).unwrap();
    }
    let exact = run(&root, &query, "", true, || Ok(())).unwrap();
    assert_eq!(exact.files.len(), 24);
    assert!(!exact.truncated);
    fs::write(path.join("last.py"), "K".repeat(128)).unwrap();
    let over = run(&root, &query, "", true, || Ok(())).unwrap();
    assert!(over.truncated);
    assert_eq!(json!(over.files), json!(exact.files));
}

#[test]
fn canceled_folded_search_discards_collected_candidates() {
    let (_temp, path, root) = fixture();
    fs::write(path.join("one.py"), "Needle").unwrap();
    fs::write(path.join("two.py"), "NEEDLE").unwrap();
    let checks = Cell::new(0);
    let result = run(&root, "needle", "", true, || {
        checks.set(checks.get() + 1);
        if checks.get() == 4 {
            return Err(io::Error::other("grant changed"));
        }
        Ok(())
    });
    assert!(matches!(result, Err(err) if err.to_string() == "grant changed"));
}
