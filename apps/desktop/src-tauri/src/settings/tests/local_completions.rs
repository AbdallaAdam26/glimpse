use super::*;
use serde_json::{Value, json};

#[test]
fn legacy_and_reset_keep_completions_off_independently_of_smart_pairs() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let legacy = json!({"defaultLevel":3,"fontSize":14,"smartPairs":true});
    fs::write(&path, legacy.to_string()).unwrap();
    assert_eq!(json!(load(dir.path()).unwrap()), legacy);
    let enabled = json!({"defaultLevel":3,"fontSize":14,"localCompletions":true});
    for expected in [enabled, legacy] {
        let settings = ReaderSettings::from_input(expected.clone()).unwrap();
        save(dir.path(), settings).unwrap();
        let disk: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(disk, expected);
        assert_eq!(json!(load(dir.path()).unwrap()), expected);
    }
}

#[test]
fn rejects_non_true_values_and_duplicate_keys() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for value in [
        json!(false),
        Value::Null,
        json!("true"),
        json!(1),
        json!([true]),
        json!({}),
    ] {
        let input = json!({"defaultLevel":3,"fontSize":14,"localCompletions":value});
        fs::write(&path, input.to_string()).unwrap();
        assert_eq!(ReaderSettings::from_input(input), Err(INVALID));
        assert_eq!(load(dir.path()), Err(INVALID));
    }
    fs::write(
        path,
        r#"{"defaultLevel":3,"fontSize":14,"localCompletions":true,"localCompletions":true}"#,
    )
    .unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
}
