use super::*;
use serde_json::{Value, json};

#[test]
fn preview_lines_round_trip_and_reset_to_the_legacy_shape() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let legacy = json!({"defaultLevel":1,"fontSize":18,"smartPairs":true});
    fs::write(&path, legacy.to_string()).unwrap();
    let default = PreviewLines::try_from(3).unwrap();
    assert_eq!(ReaderSettings::default().preview_lines, default);
    assert_eq!(load(dir.path()).unwrap().preview_lines, default);
    for count in [1, 2, 3, 4, 5] {
        let mut input = legacy.clone();
        input["previewLines"] = json!(count);
        save(
            dir.path(),
            ReaderSettings::from_input(input.clone()).unwrap(),
        )
        .unwrap();
        let loaded = load(dir.path()).unwrap();
        assert_eq!(loaded.preview_lines, PreviewLines::try_from(count).unwrap());
        let expected = if count == 3 { &legacy } else { &input };
        assert_eq!(&json!(loaded), expected);
        assert_eq!(
            &serde_json::from_slice::<Value>(&fs::read(&path).unwrap()).unwrap(),
            expected
        );
    }
    save(
        dir.path(),
        ReaderSettings::from_input(legacy.clone()).unwrap(),
    )
    .unwrap();
    assert_eq!(json!(load(dir.path()).unwrap()), legacy);
}

#[test]
fn preview_lines_reject_invalid_inputs_and_duplicate_file_keys() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for value in [
        json!(-1),
        json!(0),
        json!(6),
        json!(256),
        json!(2.5),
        json!(3.0),
        json!("3"),
        json!(true),
        Value::Null,
        json!([]),
        json!({}),
    ] {
        let input = json!({"defaultLevel":3,"fontSize":14,"previewLines":value});
        assert_eq!(ReaderSettings::from_input(input.clone()), Err(INVALID));
        fs::write(&path, input.to_string()).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
    }
    let duplicate = r#"{"defaultLevel":3,"fontSize":14,"previewLines":1,"previewLines":5}"#;
    fs::write(&path, duplicate).unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
    assert_eq!(fs::read_to_string(&path).unwrap(), duplicate);
}
