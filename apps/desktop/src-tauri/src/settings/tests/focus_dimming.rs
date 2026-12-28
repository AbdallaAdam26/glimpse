use super::*;
use serde_json::{Value, json};

#[test]
fn focus_dimming_round_trips_and_resets_without_changing_other_preferences() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let legacy = json!({"defaultLevel":2,"fontSize":18});
    let display = json!({"wrap":true,"lineNumbers":"off","activeLine":false,"whitespace":"all"});
    let mut custom = legacy.clone();
    custom["display"] = display;
    custom["blockSummaries"] = json!(false);

    for base in [legacy, custom] {
        fs::write(&path, base.to_string()).unwrap();
        let original = load(dir.path()).unwrap();
        assert_eq!(serde_json::to_value(&original).unwrap(), base);
        assert_eq!(fs::read_to_string(&path).unwrap(), base.to_string());
        for mode in [
            Some("subtle"),
            Some("medium"),
            Some("off"),
            Some("medium"),
            None,
        ] {
            let mut input = base.clone();
            if let Some(mode) = mode {
                input["focusDimming"] = json!(mode);
            }
            let settings = ReaderSettings::from_input(input.clone()).unwrap();
            let expected = if mode == Some("off") || mode.is_none() {
                &base
            } else {
                &input
            };
            if expected == &base {
                assert_eq!(settings, original);
            }
            save(dir.path(), settings).unwrap();
            let disk: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
            assert_eq!(&disk, expected);
            assert_eq!(
                &serde_json::to_value(load(dir.path()).unwrap()).unwrap(),
                expected
            );
        }
    }
}

#[test]
fn explicit_off_on_disk_loads_without_rewriting_and_saves_compactly() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let input = r#"{"defaultLevel":3,"fontSize":14,"blockSummaries":true,"focusDimming":"off"}"#;
    fs::write(&path, input).unwrap();
    let settings = load(dir.path()).unwrap();
    assert_eq!(settings.focus_dimming, FocusDimming::Off);
    assert_eq!(fs::read_to_string(&path).unwrap(), input);
    save(dir.path(), settings).unwrap();
    assert_eq!(
        fs::read_to_string(&path).unwrap(),
        r#"{"defaultLevel":3,"fontSize":14}"#
    );
}

#[test]
fn focus_dimming_rejects_non_strings_unknown_modes_and_duplicate_fields() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for value in [
        json!(null),
        json!(false),
        json!(1),
        json!(["off"]),
        json!({"medium":null}),
        json!(""),
        json!("Subtle"),
        json!("off "),
        json!("strong"),
    ] {
        let input = json!({"defaultLevel":3,"fontSize":14,"focusDimming":value});
        assert_eq!(ReaderSettings::from_input(input.clone()), Err(INVALID));
        fs::write(&path, input.to_string()).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
        assert_eq!(fs::read_to_string(&path).unwrap(), input.to_string());
    }
    let duplicate =
        r#"{"defaultLevel":3,"fontSize":14,"focusDimming":"off","focusDimming":"medium"}"#;
    fs::write(&path, duplicate).unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
    assert_eq!(fs::read_to_string(&path).unwrap(), duplicate);
}
