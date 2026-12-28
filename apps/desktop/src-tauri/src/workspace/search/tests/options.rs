use super::*;

fn find(text: &str, query: &str, ignore_case: bool, whole_word: bool) -> Results {
    let (_temp, path, root) = fixture();
    fs::write(path.join("file.ts"), text).unwrap();
    run(
        &root,
        query,
        Options {
            ignore_case,
            whole_word,
            ..Options::default()
        },
        || Ok(()),
    )
    .unwrap()
}

#[test]
fn case_folding_is_literal_and_returns_exact_disk_spelling_and_utf16_positions() {
    let result = find("\t🦀K.* k.*\r\nK123\rk.*\nxxK.*", "k.*", true, false);
    assert_eq!(
        json!(result),
        json!({
            "matches":[
                {"relativePath":"file.ts","line":1,"column":4,"preview":"\t🦀K.* k.*","matched":"K.*"},
                {"relativePath":"file.ts","line":3,"column":1,"preview":"k.*","matched":"k.*"},
                {"relativePath":"file.ts","line":4,"column":3,"preview":"xxK.*","matched":"K.*"}
            ], "truncated":false, "skipped":0
        })
    );
    assert!(find("Straße", "STRASSE", true, false).matches.is_empty());
    assert!(find("e\u{301}", "É", true, false).matches.is_empty());
}

#[test]
fn whole_word_checks_both_neighbors_and_finds_the_first_qualifying_hit() {
    let mut text = String::new();
    for neighbor in [
        'é', '界', '\u{301}', '\u{903}', 'Ⅷ', '²', '4', '_', '‿', '$', '\u{200c}', '\u{200d}',
    ] {
        text.push_str(&format!("{neighbor}cat cat{neighbor}\n"));
    }
    text.push_str("CAT cat$ 🦀cat! cat");
    let result = find(&text, "cat", false, true);
    assert_eq!(result.matches.len(), 1);
    let hit = &result.matches[0];
    assert_eq!((hit.line, hit.column), (13, 12));
    assert_eq!(hit.matched.as_deref(), Some("cat"));
    let folded = find(&text, "cat", true, true);
    assert_eq!(folded.matches.len(), 1);
    assert_eq!(folded.matches[0].matched.as_deref(), Some("CAT"));
    assert_eq!(folded.matches[0].column, 1);
}

#[test]
fn rejected_matches_do_not_hide_overlapping_or_punctuation_hits() {
    let result = find("xa-a-a\nXA-K-K-K", "a-a", false, true);
    assert_eq!(result.matches[0].column, 4);
    let result = find("xK-K-K", "k-k", true, true);
    assert_eq!(result.matches[0].column, 4);
    assert_eq!(result.matches[0].matched.as_deref(), Some("K-K"));
    assert_eq!(find("x.* .*!", ".*", false, true).matches[0].column, 5);
}

#[test]
fn overlong_folded_hit_marks_partial_and_later_lines_still_match() {
    let query = "k".repeat(44);
    let exact = format!("{}kk", "K".repeat(42));
    assert_eq!(exact.len(), 128);
    let side = "🦀".repeat(100);
    let text = format!("{} {query}\r\n{side}{exact}{side}\n{query}", "K".repeat(44));
    let result = find(&text, &query, true, true);
    assert!(result.truncated);
    assert_eq!(result.skipped, 0);
    assert_eq!(result.matches.len(), 2);
    let hit = &result.matches[0];
    assert_eq!((hit.line, hit.column), (2, 201));
    assert_eq!(hit.matched.as_ref(), Some(&exact));
    assert!(hit.preview.contains(&exact) && hit.preview.len() <= PREVIEW_BYTES);
    assert_eq!(result.matches[1].line, 3);
}

#[test]
fn configured_search_respects_hit_and_time_budgets() {
    let result = find(&"abc ABC\n".repeat(MAX_HITS + 1), "abc", true, true);
    assert!(result.truncated);
    assert_eq!(result.matches.len(), MAX_HITS);
    let matcher = Matcher::new(
        "a",
        &Options {
            ignore_case: false,
            whole_word: true,
            ..Options::default()
        },
    )
    .unwrap();
    assert!(matcher.first("aaaa a", Instant::now()).is_err());
}
