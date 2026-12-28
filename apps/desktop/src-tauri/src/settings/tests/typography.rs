use super::*;
use serde_json::{Value, json};

#[test]
fn legacy_and_explicit_typography_defaults_save_compactly() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let legacy = r#"{"defaultLevel":2,"fontSize":19}"#;
    let explicit = r#"{"defaultLevel":2,"fontSize":19,"fontFamily":"system","lineSpacing":"standard","ligatures":false}"#;
    for input in [legacy, explicit] {
        fs::write(&path, input).unwrap();
        let loaded = load(dir.path()).unwrap();
        assert_eq!(loaded, preferences(2, 19));
        assert_eq!(serde_json::to_string(&loaded).unwrap(), legacy);
        assert_eq!(fs::read_to_string(&path).unwrap(), input);
        save(dir.path(), loaded).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), legacy);
    }
}

#[test]
fn typography_combinations_and_resets_preserve_other_preferences() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let base = json!({
        "defaultLevel":4, "fontSize":21, "blockSummaries":false,
        "focusDimming":"subtle", "contextLimitKiB":32,
        "display":{"wrap":true,"lineNumbers":"off","activeLine":false,"whitespace":"all"}
    });
    for family in ["system", "menlo", "monaco", "courier"] {
        for spacing in ["compact", "standard", "relaxed"] {
            for ligatures in [false, true] {
                let mut input = base.clone();
                input["fontFamily"] = json!(family);
                input["lineSpacing"] = json!(spacing);
                input["ligatures"] = json!(ligatures);
                let settings = ReaderSettings::from_input(input.clone()).unwrap();
                save(dir.path(), settings).unwrap();
                let expected = input.as_object_mut().unwrap();
                if family == "system" {
                    expected.remove("fontFamily");
                }
                if spacing == "standard" {
                    expected.remove("lineSpacing");
                }
                if !ligatures {
                    expected.remove("ligatures");
                }
                let disk: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
                assert_eq!(disk, input);
                assert_eq!(json!(load(dir.path()).unwrap()), input);
            }
        }
    }
    save(
        dir.path(),
        ReaderSettings::from_input(base.clone()).unwrap(),
    )
    .unwrap();
    assert_eq!(json!(load(dir.path()).unwrap()), base);
}

#[test]
fn invalid_typography_rejected_by_ipc_and_disk_without_rewriting() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for (key, bad) in [
        (
            "fontFamily",
            json!([null, 1, false, [], {"menlo":null}, "Menlo", "other", "url(x)"]),
        ),
        (
            "lineSpacing",
            json!([null, 1.65, false, [], {"compact":null}, "Standard", "compact ", "wide"]),
        ),
        ("ligatures", json!([null, 0, 1, "false", [], {}])),
    ] {
        for value in bad.as_array().unwrap() {
            let input = json!({"defaultLevel":3,"fontSize":14,(key):value});
            assert_eq!(
                ReaderSettings::from_input(input.clone()),
                Err(INVALID),
                "{input}"
            );
            fs::write(&path, input.to_string()).unwrap();
            assert_eq!(load(dir.path()), Err(INVALID), "{input}");
            assert_eq!(fs::read_to_string(&path).unwrap(), input.to_string());
        }
    }
    for pair in [
        r#""fontFamily":"monaco""#,
        r#""lineSpacing":"compact""#,
        r#""ligatures":true"#,
    ] {
        let input = format!(r#"{{"defaultLevel":3,"fontSize":14,{pair},{pair}}}"#);
        fs::write(&path, &input).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
        assert_eq!(fs::read_to_string(&path).unwrap(), input);
    }
}
