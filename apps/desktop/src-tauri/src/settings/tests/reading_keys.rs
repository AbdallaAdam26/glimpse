use super::*;
use serde_json::{Value, json};

pub(crate) fn defaults() -> Value {
    json!({"outline":"1","summary":"2","preview":"3","source":"4","nextBlock":"j","previousBlock":"k","browseBlocks":"b"})
}

pub(crate) fn custom() -> Value {
    json!({"outline":"a","summary":"z","preview":"0","source":"9","nextBlock":"k","previousBlock":"j","browseBlocks":"1"})
}

#[test]
fn missing_or_explicit_defaults_keep_legacy_settings_compact() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let legacy = json!({"defaultLevel":2,"fontSize":16,"evidenceRows":3});
    fs::write(&path, legacy.to_string()).unwrap();
    assert_eq!(json!(load(dir.path()).unwrap().reading_keys), defaults());
    for layout in [custom(), defaults()] {
        let mut input = legacy.clone();
        input["readingKeys"] = layout.clone();
        let settings = ReaderSettings::from_input(input.clone()).unwrap();
        save(dir.path(), settings).unwrap();
        let loaded = load(dir.path()).unwrap();
        assert_eq!(json!(loaded.reading_keys), layout);
        let expected = if layout == defaults() {
            legacy.clone()
        } else {
            input
        };
        assert_eq!(json!(loaded), expected);
        assert_eq!(
            serde_json::from_slice::<Value>(&fs::read(&path).unwrap()).unwrap(),
            expected
        );
    }
}

#[test]
fn only_complete_objects_of_distinct_lowercase_ascii_letters_or_digits_are_valid() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let reject = |keys: Value| {
        let input = json!({"defaultLevel":3,"fontSize":14,"readingKeys":keys});
        assert_eq!(ReaderSettings::from_input(input.clone()), Err(INVALID));
        fs::write(&path, input.to_string()).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
    };
    reject(Value::Null);
    reject(json!(["1", "2", "3", "4", "j", "k", "b"]));
    let mut extra = defaults();
    extra["escape"] = json!("e");
    reject(extra);
    for field in defaults().as_object().unwrap().keys() {
        let mut missing = defaults();
        missing.as_object_mut().unwrap().remove(field);
        reject(missing);
        for bad in [
            json!(""),
            json!("ab"),
            json!("A"),
            json!(" "),
            json!("!"),
            json!("é"),
            json!("２"),
            json!(1),
            json!(true),
            Value::Null,
        ] {
            let mut keys = defaults();
            keys[field] = bad;
            reject(keys);
        }
        let mut duplicate = defaults();
        duplicate[field] = json!(if field == "outline" { "2" } else { "1" });
        reject(duplicate);
    }
    let raw = json!({"defaultLevel":3,"fontSize":14,"readingKeys":defaults()}).to_string();
    let duplicate = raw.replace(r#""outline":"1""#, r#""outline":"1","outl\u0069ne":"1""#);
    fs::write(&path, duplicate).unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
}
