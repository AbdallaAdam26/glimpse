use super::*;
use serde_json::{Value, json};

#[test]
fn legacy_and_explicit_zero_load_without_rewriting_and_save_compactly() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let legacy = r#"{"defaultLevel":3,"fontSize":14}"#;
    let zero = r#"{"defaultLevel":3,"fontSize":14,"contextLimitKiB":0}"#;
    for input in [legacy, zero] {
        fs::write(&path, input).unwrap();
        let loaded = load(dir.path()).unwrap();
        assert_eq!(loaded, ReaderSettings::default());
        assert_eq!(serde_json::to_string(&loaded).unwrap(), legacy);
        assert_eq!(fs::read_to_string(&path).unwrap(), input);
        save(dir.path(), loaded).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), legacy);
    }
}

#[test]
fn all_limits_round_trip_and_reset_independently_of_other_overrides() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let base = json!({
        "defaultLevel": 1, "fontSize": 19, "focusDimming": "medium", "blockSummaries": false,
        "display": {"wrap":true, "lineNumbers":"relative", "activeLine":false, "whitespace":"trailing"}
    });
    for limit in [Some(8), Some(32), Some(128), Some(0), Some(32), None] {
        let mut input = base.clone();
        if let Some(value) = limit {
            input["contextLimitKiB"] = json!(value);
        }
        let settings = ReaderSettings::from_input(input.clone()).unwrap();
        save(dir.path(), settings).unwrap();
        let expected = if limit.unwrap_or_default() == 0 {
            &base
        } else {
            &input
        };
        let disk: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(&disk, expected);
        assert_eq!(&json!(load(dir.path()).unwrap()), expected);
    }
}

#[test]
fn invalid_limits_and_duplicate_disk_keys_fail_without_rewriting() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for value in [
        json!(null),
        json!(false),
        json!("8"),
        json!(-1),
        json!(1),
        json!(16),
        json!(64),
        json!(256),
        json!(8.0),
        json!(32.5),
        json!([8]),
        json!({}),
    ] {
        let input = json!({"defaultLevel":3,"fontSize":14,"contextLimitKiB":value});
        assert_eq!(ReaderSettings::from_input(input.clone()), Err(INVALID));
        fs::write(&path, input.to_string()).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
        assert_eq!(fs::read_to_string(&path).unwrap(), input.to_string());
    }
    for input in [
        r#"{"defaultLevel":3,"fontSize":14,"contextLimitKiB":8,"contextLimitKiB":32}"#,
        r#"{"defaultLevel":3,"fontSize":14,"contextLimitKib":32}"#,
    ] {
        fs::write(&path, input).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
        assert_eq!(fs::read_to_string(&path).unwrap(), input);
    }
}
