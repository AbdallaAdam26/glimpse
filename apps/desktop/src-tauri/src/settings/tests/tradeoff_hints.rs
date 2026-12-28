use super::*;
use serde_json::{Value, json};

#[test]
fn omission_restores_hints_without_changing_summary_or_peek_preferences() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for legacy in [
        json!({"defaultLevel":3,"fontSize":14}),
        json!({"defaultLevel":2,"fontSize":16,"summaryPlacement":"inline","blockSummaries":false,"peekInsights":false}),
    ] {
        fs::write(&path, legacy.to_string()).unwrap();
        let original = load(dir.path()).unwrap();
        assert!(original.tradeoff_hints);
        assert_eq!(json!(original), legacy);
        let mut disabled = legacy.clone();
        disabled["tradeoffHints"] = json!(false);
        for expected in [disabled, legacy] {
            let settings = ReaderSettings::from_input(expected.clone()).unwrap();
            save(dir.path(), settings).unwrap();
            let disk: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
            assert_eq!(disk, expected);
            assert_eq!(json!(load(dir.path()).unwrap()), expected);
        }
    }
}

#[test]
fn rejects_any_present_value_except_literal_false_and_rejects_duplicates() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for value in [
        json!(true),
        Value::Null,
        json!("false"),
        json!(0),
        json!([false]),
        json!({}),
    ] {
        let input = json!({"defaultLevel":3,"fontSize":14,"tradeoffHints":value});
        fs::write(&path, input.to_string()).unwrap();
        assert_eq!(ReaderSettings::from_input(input), Err(INVALID));
        assert_eq!(load(dir.path()), Err(INVALID));
    }
    fs::write(
        path,
        r#"{"defaultLevel":3,"fontSize":14,"tradeoffHints":false,"tradeoffHints":false}"#,
    )
    .unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
}
