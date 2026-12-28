use super::*;
use serde_json::json;

#[test]
fn legacy_and_reset_omit_peek_insights_independently_of_block_summaries() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let legacy = json!({"defaultLevel":2,"fontSize":16,"blockSummaries":false});
    fs::write(&path, legacy.to_string()).unwrap();
    let original = load(dir.path()).unwrap();
    assert!(original.peek_insights);
    assert_eq!(json!(original), legacy);

    let mut disabled = legacy.clone();
    disabled["peekInsights"] = json!(false);
    let settings = ReaderSettings::from_input(disabled.clone()).unwrap();
    save(dir.path(), settings).unwrap();
    assert_eq!(json!(load(dir.path()).unwrap()), disabled);

    save(dir.path(), original).unwrap();
    assert_eq!(json!(load(dir.path()).unwrap()), legacy);
}

#[test]
fn only_literal_false_is_valid_when_present() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for value in [
        json!(true),
        json!(null),
        json!("false"),
        json!(0),
        json!([false]),
        json!({}),
    ] {
        let input = json!({"defaultLevel":3,"fontSize":14,"peekInsights":value});
        fs::write(&path, input.to_string()).unwrap();
        assert_eq!(ReaderSettings::from_input(input), Err(INVALID));
        assert_eq!(load(dir.path()), Err(INVALID));
    }
    fs::write(
        path,
        r#"{"defaultLevel":3,"fontSize":14,"peekInsights":false,"peekInsights":false}"#,
    )
    .unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
}
