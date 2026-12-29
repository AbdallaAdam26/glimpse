use super::*;
use serde_json::{Value, json};

#[test]
fn explanation_size_round_trips_independently_and_omits_thirteen() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let legacy = json!({"defaultLevel":2,"fontSize":24,"contextSide":"left"});
    let default = ExplanationSize::try_from(13).unwrap();
    assert_eq!(load(dir.path()).unwrap().explanation_size, default);
    fs::write(&path, legacy.to_string()).unwrap();
    assert_eq!(load(dir.path()).unwrap().explanation_size, default);
    for size in 12..=20 {
        let mut input = legacy.clone();
        input["explanationSize"] = json!(size);
        save(
            dir.path(),
            ReaderSettings::from_input(input.clone()).unwrap(),
        )
        .unwrap();
        let loaded = load(dir.path()).unwrap();
        assert_eq!(
            loaded.explanation_size,
            ExplanationSize::try_from(size).unwrap()
        );
        let expected = if size == 13 { &legacy } else { &input };
        assert_eq!(&json!(loaded), expected);
        let disk: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(&disk, expected);
    }
}

#[test]
fn explanation_size_rejects_out_of_range_noninteger_and_duplicate_values() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for value in [
        json!(-1),
        json!(0),
        json!(11),
        json!(21),
        json!(256),
        json!(13.0),
        json!(13.5),
        json!("13"),
        json!(true),
        Value::Null,
        json!([]),
        json!({}),
    ] {
        let input = json!({"defaultLevel":3,"fontSize":14,"explanationSize":value});
        assert_eq!(ReaderSettings::from_input(input.clone()), Err(INVALID));
        fs::write(&path, input.to_string()).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
        assert_eq!(fs::read_to_string(&path).unwrap(), input.to_string());
    }
    let duplicate = r#"{"defaultLevel":3,"fontSize":14,"explanationSize":13,"explanationSize":20}"#;
    fs::write(&path, duplicate).unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
}
