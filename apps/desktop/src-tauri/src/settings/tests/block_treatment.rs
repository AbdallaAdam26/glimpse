use super::*;
use serde_json::{Value, json};

#[test]
fn block_treatments_round_trip_and_reset_to_minimal_without_losing_overrides() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let legacy = json!({"defaultLevel":2,"fontSize":18,"previewLines":4,"focusDimming":"subtle"});
    fs::write(&path, legacy.to_string()).unwrap();
    assert_eq!(
        load(dir.path()).unwrap().block_treatment,
        BlockTreatment::Minimal
    );
    assert_eq!(
        ReaderSettings::default().block_treatment,
        BlockTreatment::Minimal
    );
    for mode in ["document", "bordered", "minimal", "guides"] {
        let mut input = legacy.clone();
        input["blockTreatment"] = json!(mode);
        save(
            dir.path(),
            ReaderSettings::from_input(input.clone()).unwrap(),
        )
        .unwrap();
        let expected = if mode == "minimal" { &legacy } else { &input };
        let disk: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(&disk, expected);
        assert_eq!(&json!(load(dir.path()).unwrap()), expected);
    }
    save(
        dir.path(),
        ReaderSettings::from_input(legacy.clone()).unwrap(),
    )
    .unwrap();
    assert_eq!(json!(load(dir.path()).unwrap()), legacy);
}

#[test]
fn block_treatment_requires_one_exact_string() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for value in [
        Value::Null,
        json!(false),
        json!(1),
        json!(["guides"]),
        json!({"minimal":null}),
        json!(""),
        json!("Minimal"),
        json!("document "),
        json!("border"),
        json!("guide"),
    ] {
        let input = json!({"defaultLevel":3,"fontSize":14,"blockTreatment":value});
        assert_eq!(ReaderSettings::from_input(input.clone()), Err(INVALID));
        fs::write(&path, input.to_string()).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
    }
    let duplicate =
        r#"{"defaultLevel":3,"fontSize":14,"blockTreatment":"minimal","blockTreatment":"guides"}"#;
    fs::write(&path, duplicate).unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
    assert_eq!(fs::read_to_string(&path).unwrap(), duplicate);
}
