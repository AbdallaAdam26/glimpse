use super::*;
use serde_json::{Value, json};

#[test]
fn context_side_defaults_right_and_resets_by_omission() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    assert_eq!(load(dir.path()).unwrap().context_side, ContextSide::Right);
    assert!(!path.exists());
    let legacy = json!({"defaultLevel":2,"fontSize":16,"summaryPlacement":"inline"});
    fs::write(&path, legacy.to_string()).unwrap();
    assert_eq!(load(dir.path()).unwrap().context_side, ContextSide::Right);
    let mut left = legacy.clone();
    left["contextSide"] = json!("left");
    for (input, side) in [(left, ContextSide::Left), (legacy, ContextSide::Right)] {
        let settings = ReaderSettings::from_input(input.clone()).unwrap();
        save(dir.path(), settings).unwrap();
        let loaded = load(dir.path()).unwrap();
        assert_eq!(loaded.context_side, side);
        assert_eq!(json!(loaded), input);
        let disk: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(disk, input);
    }
}

#[test]
fn context_side_rejects_everything_except_one_literal_left() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for value in [
        Value::Null,
        json!("right"),
        json!("Left"),
        json!("left "),
        json!(""),
        json!(false),
        json!(1),
        json!(["left"]),
        json!({"left":null}),
    ] {
        let input = json!({"defaultLevel":3,"fontSize":14,"contextSide":value});
        assert_eq!(ReaderSettings::from_input(input.clone()), Err(INVALID));
        fs::write(&path, input.to_string()).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
        assert_eq!(fs::read_to_string(&path).unwrap(), input.to_string());
    }
    let duplicate = r#"{"defaultLevel":3,"fontSize":14,"contextSide":"left","contextSide":"left"}"#;
    fs::write(&path, duplicate).unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
}
