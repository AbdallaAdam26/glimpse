use super::*;
use serde_json::{Value, json};

fn input() -> Value {
    json!({"defaultLevel":3,"fontSize":14,"display":{
        "wrap":false,"lineNumbers":"absolute","activeLine":true,"whitespace":"off"
    }})
}

#[test]
fn cursor_style_round_trips_and_omission_restores_standard() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for style in ["wide", "underline"] {
        let mut value = input();
        value["display"]["cursorStyle"] = json!(style);
        save(
            dir.path(),
            ReaderSettings::from_input(value.clone()).unwrap(),
        )
        .unwrap();
        assert_eq!(json!(load(dir.path()).unwrap()), value);
    }
    save(dir.path(), ReaderSettings::from_input(input()).unwrap()).unwrap();
    let disk: Value = serde_json::from_slice(&fs::read(path).unwrap()).unwrap();
    assert_eq!(disk, json!({"defaultLevel":3,"fontSize":14}));
}

#[test]
fn rejects_malformed_and_duplicate_cursor_styles() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for style in [
        Value::Null,
        json!("standard"),
        json!("Wide"),
        json!("underline "),
        json!(false),
        json!(1),
        json!(["wide"]),
        json!({"wide":null}),
    ] {
        let mut value = input();
        value["display"]["cursorStyle"] = style;
        fs::write(&path, value.to_string()).unwrap();
        assert_eq!(ReaderSettings::from_input(value), Err(INVALID));
        assert_eq!(load(dir.path()), Err(INVALID));
    }
    let duplicate = input().to_string().replace(
        r#""wrap":false"#,
        r#""wrap":false,"cursorStyle":"wide","cursorStyle":"underline""#,
    );
    fs::write(path, duplicate).unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
}
