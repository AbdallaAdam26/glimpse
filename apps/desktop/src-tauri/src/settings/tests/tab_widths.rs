use super::*;
use serde_json::{Value, json};

fn input(widths: Value) -> Value {
    json!({"defaultLevel":3,"fontSize":14,"display":{
        "wrap":false,"lineNumbers":"absolute","activeLine":true,"whitespace":"off",
        "tabWidths":widths
    }})
}

#[test]
fn sparse_tab_widths_keep_explicit_overrides_and_omit_empty_maps() {
    let dir = tempdir().unwrap();
    for widths in [
        json!({"rust":4}),
        json!({"default":4}),
        json!({"default":8,"typescript":2,"javascript":2,"python":4,"rust":8}),
    ] {
        let value = input(widths);
        save(
            dir.path(),
            ReaderSettings::from_input(value.clone()).unwrap(),
        )
        .unwrap();
        assert_eq!(json!(load(dir.path()).unwrap()), value);
    }
    for wrap in [true, false] {
        let mut value = input(json!({}));
        value["display"]["wrap"] = json!(wrap);
        save(
            dir.path(),
            ReaderSettings::from_input(value.clone()).unwrap(),
        )
        .unwrap();
        value["display"]
            .as_object_mut()
            .unwrap()
            .remove("tabWidths");
        if !wrap {
            value.as_object_mut().unwrap().remove("display");
        }
        let bytes = fs::read(dir.path().join(FILE)).unwrap();
        assert_eq!(serde_json::from_slice::<Value>(&bytes).unwrap(), value);
        assert_eq!(json!(load(dir.path()).unwrap()), value);
    }
}

#[test]
fn invalid_tab_widths_reject_ipc_and_disk_without_rewriting() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for widths in [
        Value::Null,
        json!([]),
        json!([["rust", 4]]),
        json!(4),
        json!({"Rust":4}),
        json!({"js":2}),
        json!({"python":null}),
        json!({"rust":"4"}),
        json!({"default":4.0}),
        json!({"javascript":false}),
        json!({"typescript":0}),
        json!({"default":3}),
        json!({"default":2,"rust":16}),
    ] {
        let value = input(widths);
        assert_eq!(ReaderSettings::from_input(value.clone()), Err(INVALID));
        fs::write(&path, value.to_string()).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
        assert_eq!(fs::read_to_string(&path).unwrap(), value.to_string());
    }
    let duplicate = input(json!({"rust":2}))
        .to_string()
        .replace(r#""rust":2"#, r#""rust":2,"rust":8"#);
    fs::write(&path, duplicate).unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
}
