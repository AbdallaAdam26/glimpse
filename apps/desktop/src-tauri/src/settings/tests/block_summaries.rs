use super::*;
use serde_json::{Value, json};

#[test]
fn block_summaries_default_on_and_omit_true_for_legacy_settings() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    assert!(load(dir.path()).unwrap().block_summaries);
    assert!(!path.exists());
    let legacy = json!({"defaultLevel": 2, "fontSize": 19});
    for input in [
        legacy.clone(),
        json!({"defaultLevel": 2, "fontSize": 19, "blockSummaries": true}),
    ] {
        fs::write(&path, input.to_string()).unwrap();
        let loaded = load(dir.path()).unwrap();
        assert!(loaded.block_summaries);
        assert_eq!(loaded.summary_placement, SummaryPlacement::Bottom);
        assert_eq!(serde_json::to_value(&loaded).unwrap(), legacy);
        assert_eq!(fs::read_to_string(&path).unwrap(), input.to_string());
        let ipc = ReaderSettings::from_input(input).unwrap();
        assert_eq!(ipc, loaded);
        save(dir.path(), ipc).unwrap();
        assert_eq!(
            fs::read_to_string(&path).unwrap(),
            r#"{"defaultLevel":2,"fontSize":19}"#
        );
    }
}

#[test]
fn block_summaries_round_trip_independently_of_display_overrides() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let base = json!({"defaultLevel": 4, "fontSize": 24});
    let mut custom = base.clone();
    custom["display"] = json!({
        "wrap": true, "lineNumbers": "relative", "activeLine": false, "whitespace": "trailing"
    });
    let mut inline = custom.clone();
    inline["summaryPlacement"] = json!("inline");
    let mut file = custom.clone();
    file["summaryPlacement"] = json!("file");
    for settings in [base, inline, file, custom] {
        for flag in [None, Some(false), Some(true), Some(false), None] {
            let mut input = settings.clone();
            if let Some(value) = flag {
                input["blockSummaries"] = json!(value);
            }
            let mut expected = settings.clone();
            if flag == Some(false) {
                expected["blockSummaries"] = json!(false);
            }
            save(dir.path(), ReaderSettings::from_input(input).unwrap()).unwrap();
            let disk: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
            assert_eq!(disk, expected);
            let loaded = load(dir.path()).unwrap();
            assert_eq!(loaded.block_summaries, flag.unwrap_or(true));
            if settings.get("summaryPlacement").is_none() {
                assert_eq!(loaded.summary_placement, SummaryPlacement::Bottom);
            }
            assert_eq!(serde_json::to_value(loaded).unwrap(), expected);
        }
    }
}

#[test]
fn block_summaries_reject_non_booleans_and_duplicate_disk_keys() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for value in [
        json!(null),
        json!(0),
        json!(1),
        json!("false"),
        json!([]),
        json!({}),
    ] {
        let input = json!({"defaultLevel":3,"fontSize":14,"blockSummaries":value});
        assert_eq!(ReaderSettings::from_input(input.clone()), Err(INVALID));
        fs::write(&path, input.to_string()).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
        assert_eq!(fs::read_to_string(&path).unwrap(), input.to_string());
    }
    let duplicate =
        r#"{"defaultLevel":3,"fontSize":14,"blockSummaries":false,"blockSummaries":true}"#;
    fs::write(&path, duplicate).unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
    assert_eq!(fs::read_to_string(&path).unwrap(), duplicate);
}

#[test]
fn summary_placement_rejects_invalid_values_and_duplicate_keys() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for value in [
        Value::Null,
        json!(false),
        json!(1),
        json!(["inline"]),
        json!({"inline":null}),
        json!(""),
        json!("bottom"),
        json!("Inline"),
        json!("inline "),
        json!("File"),
        json!("file "),
        json!({"file":null}),
    ] {
        let input = json!({"defaultLevel":3,"fontSize":14,"summaryPlacement":value});
        assert_eq!(ReaderSettings::from_input(input.clone()), Err(INVALID));
        fs::write(&path, input.to_string()).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
        assert_eq!(fs::read_to_string(&path).unwrap(), input.to_string());
    }
    let duplicate = r#"{"defaultLevel":3,"fontSize":14,"summaryPlacement":"inline","summaryPlacement":"inline"}"#;
    fs::write(&path, duplicate).unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
}
