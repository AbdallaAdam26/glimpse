use super::*;
use serde_json::{Value, json};

#[test]
fn evidence_rows_round_trip_independently_of_preview_lines() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let legacy = json!({"defaultLevel":2,"fontSize":16,"previewLines":4});
    let default = EvidenceRows::try_from(5).unwrap();
    assert_eq!(load(dir.path()).unwrap().evidence_rows, default);
    fs::write(&path, legacy.to_string()).unwrap();
    assert_eq!(load(dir.path()).unwrap().evidence_rows, default);
    for rows in [3, 10, 0, 5] {
        let mut input = legacy.clone();
        input["evidenceRows"] = json!(rows);
        let settings = ReaderSettings::from_input(input.clone()).unwrap();
        save(dir.path(), settings).unwrap();
        let loaded = load(dir.path()).unwrap();
        assert_eq!(loaded.evidence_rows, EvidenceRows::try_from(rows).unwrap());
        let expected = if rows == 5 { legacy.clone() } else { input };
        assert_eq!(json!(loaded), expected);
        assert_eq!(
            serde_json::from_slice::<Value>(&fs::read(&path).unwrap()).unwrap(),
            expected
        );
    }
}

#[test]
fn evidence_rows_reject_invalid_values_and_duplicate_keys() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for value in [
        json!(-1),
        json!(1),
        json!(2),
        json!(0.0),
        json!("0"),
        json!(4),
        json!(6),
        json!(11),
        json!(256),
        json!(3.5),
        json!(5.0),
        json!("3"),
        json!(false),
        Value::Null,
        json!([]),
        json!({}),
    ] {
        let input = json!({"defaultLevel":3,"fontSize":14,"evidenceRows":value});
        assert_eq!(ReaderSettings::from_input(input.clone()), Err(INVALID));
        fs::write(&path, input.to_string()).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
    }
    let duplicate = r#"{"defaultLevel":3,"fontSize":14,"evidenceRows":3,"evidenceRows":10}"#;
    fs::write(&path, duplicate).unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
}
