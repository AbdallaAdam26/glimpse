use super::*;
use serde_json::{Value, json};

#[test]
fn smart_pairs_are_opt_in_and_reset_without_losing_other_settings() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let legacy = json!({"defaultLevel":2,"fontSize":18,"display":{
        "wrap":true,"lineNumbers":"relative","activeLine":false,"whitespace":"trailing",
        "tabWidths":{"rust":8}
    }});
    fs::write(&path, legacy.to_string()).unwrap();
    assert!(!load(dir.path()).unwrap().smart_pairs);
    let mut enabled = legacy.clone();
    enabled["smartPairs"] = json!(true);
    let mut disabled = legacy.clone();
    disabled["smartPairs"] = json!(false);
    for (input, expected) in [
        (&enabled, &enabled),
        (&disabled, &legacy),
        (&enabled, &enabled),
        (&legacy, &legacy),
    ] {
        save(
            dir.path(),
            ReaderSettings::from_input(input.clone()).unwrap(),
        )
        .unwrap();
        let bytes = fs::read(&path).unwrap();
        assert_eq!(&serde_json::from_slice::<Value>(&bytes).unwrap(), expected);
        assert_eq!(&json!(load(dir.path()).unwrap()), expected);
    }
}

#[test]
fn smart_pairs_require_a_single_boolean_and_respect_the_byte_limit() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let valid = r#"{"defaultLevel":3,"fontSize":14,"smartPairs":true}"#;
    let padded = format!("{valid}{}", " ".repeat(MAX_BYTES as usize - valid.len()));
    fs::write(&path, &padded).unwrap();
    assert!(load(dir.path()).unwrap().smart_pairs);
    let mut invalid = vec![
        format!("{padded} "),
        valid.replace("true", r#"false,"smartPairs":true"#),
    ];
    for value in [
        Value::Null,
        json!(0),
        json!(1),
        json!("true"),
        json!("false"),
        json!([]),
        json!({}),
    ] {
        let input = json!({"defaultLevel":3,"fontSize":14,"smartPairs":value});
        assert_eq!(ReaderSettings::from_input(input.clone()), Err(INVALID));
        invalid.push(input.to_string());
    }
    for raw in invalid {
        fs::write(&path, &raw).unwrap();
        assert!(load(dir.path()).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), raw);
    }
}
