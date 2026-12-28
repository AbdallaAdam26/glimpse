use super::*;
use serde_json::{Value, json};

fn settings(wrap: bool) -> Value {
    json!({"defaultLevel":3,"fontSize":14,"display":{
        "wrap":wrap,"lineNumbers":"absolute","activeLine":true,"whitespace":"off"
    }})
}

#[test]
fn reading_width_round_trips_independently_of_wrap_and_resets_to_full() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for wrap in [false, true] {
        for width in [Some(80), Some(100), Some(120), None] {
            let mut value = settings(wrap);
            if let Some(columns) = width {
                value["display"]["readingWidth"] = json!(columns);
            }
            let input = ReaderSettings::from_input(value.clone()).unwrap();
            save(dir.path(), input).unwrap();
            if width.is_none() && !wrap {
                value.as_object_mut().unwrap().remove("display");
            }
            let disk: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
            assert_eq!(disk, value);
            assert_eq!(json!(load(dir.path()).unwrap()), value);
        }
    }
}

#[test]
fn reading_width_rejects_invalid_values_and_duplicate_keys() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for width in [
        Value::Null,
        json!(0),
        json!(81),
        json!(121),
        json!(100.0),
        json!("80"),
        json!(false),
        json!([80]),
        json!({}),
    ] {
        let mut input = settings(false);
        input["display"]["readingWidth"] = width;
        fs::write(&path, input.to_string()).unwrap();
        assert_eq!(ReaderSettings::from_input(input), Err(INVALID));
        assert_eq!(load(dir.path()), Err(INVALID));
    }
    let duplicate = settings(true).to_string().replace(
        r#""wrap":true"#,
        r#""wrap":true,"readingWidth":80,"readingWidth":120"#,
    );
    fs::write(path, duplicate).unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
}
