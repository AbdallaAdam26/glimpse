use super::storage::{MAX_BYTES, UNAVAILABLE};
use super::*;
use std::{fs, io::Read};
use tempfile::tempdir;

fn preferences(default_level: u8, font_size: u8) -> ReaderSettings {
    ReaderSettings {
        default_level,
        font_size,
        ..ReaderSettings::default()
    }
}

#[test]
fn missing_settings_return_defaults_without_creating_anything() {
    let root = tempdir().unwrap();
    let dir = root.path().join("app");
    assert_eq!(load(&dir).unwrap(), preferences(3, 14));
    assert!(!dir.exists());
    assert_eq!(load(root.path()).unwrap(), preferences(3, 14));
    assert_eq!(fs::read_dir(root.path()).unwrap().count(), 0);
}

#[test]
fn default_display_saves_only_the_two_integers_and_replaces_the_previous_file() {
    let root = tempdir().unwrap();
    let dir = root.path().join("app");
    save(&dir, preferences(1, 12)).unwrap();
    assert_eq!(load(&dir).unwrap(), preferences(1, 12));
    let mut previous = fs::File::open(dir.join(FILE)).unwrap();
    save(&dir, preferences(4, 24)).unwrap();
    assert_eq!(load(&dir).unwrap(), preferences(4, 24));
    let mut old = String::new();
    previous.read_to_string(&mut old).unwrap();
    assert_eq!(old, r#"{"defaultLevel":1,"fontSize":12}"#);
    assert_eq!(
        fs::read_to_string(dir.join(FILE)).unwrap(),
        r#"{"defaultLevel":4,"fontSize":24}"#
    );
    assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
}

#[test]
fn invalid_saves_keep_the_last_valid_preferences() {
    let dir = tempdir().unwrap();
    save(dir.path(), preferences(2, 18)).unwrap();
    for (level, size) in [(0, 14), (5, 14), (3, 11), (3, 25)] {
        assert_eq!(save(dir.path(), preferences(level, size)), Err(INVALID));
        assert_eq!(load(dir.path()).unwrap(), preferences(2, 18));
    }
}

#[test]
fn malformed_or_oversized_files_are_never_rewritten_by_load() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let large = format!(
        r#"{{"defaultLevel":1,"fontSize":12}}{}"#,
        " ".repeat(MAX_BYTES as usize)
    );
    for input in [
        "",
        "{",
        "[3,14]",
        r#"{"defaultLevel":1}"#,
        r#"{"defaultLevel":3,"fontSize":14,"path":"unexpected"}"#,
        r#"{"defaultLevel":3,"fontSize":14.5}"#,
        r#"{"defaultLevel":"3","fontSize":14}"#,
        r#"{"defaultLevel":0,"fontSize":14}"#,
        r#"{"defaultLevel":3,"fontSize":25}"#,
        r#"{"defaultLevel":3,"fontSize":14,"fontSize":18}"#,
        &large,
    ] {
        fs::write(&path, input).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
        assert_eq!(fs::read_to_string(&path).unwrap(), input);
    }
}

#[cfg(unix)]
#[test]
fn refuses_redirected_settings_files_and_directories() {
    use std::os::unix::fs::symlink;
    let root = tempdir().unwrap();
    let real = root.path().join("real");
    save(&real, preferences(1, 12)).unwrap();
    let alias = root.path().join("alias");
    symlink(&real, &alias).unwrap();
    symlink(real.join(FILE), root.path().join(FILE)).unwrap();
    for dir in [alias.as_path(), root.path()] {
        assert_eq!(load(dir), Err(UNAVAILABLE));
        assert_eq!(save(dir, preferences(3, 14)), Err(UNAVAILABLE));
    }
    assert_eq!(load(&real).unwrap(), preferences(1, 12));
}

#[test]
fn ipc_requires_named_integer_fields() {
    use serde_json::json;
    assert_eq!(
        ReaderSettings::from_input(json!({"defaultLevel":3,"fontSize":14})),
        Ok(ReaderSettings::default())
    );
    for value in [
        json!([3, 14]),
        json!({"defaultLevel":3,"fontSize":14,"history":[]}),
        json!({"defaultLevel":3.2,"fontSize":14}),
        json!({"defaultLevel":3,"fontSize":"14"}),
        json!({"defaultLevel":-1,"fontSize":14}),
    ] {
        assert_eq!(ReaderSettings::from_input(value), Err(INVALID));
    }
}

#[test]
fn legacy_and_explicit_defaults_use_the_same_compact_shape() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let legacy = r#"{"defaultLevel":2,"fontSize":19}"#;
    let explicit = r#"{"defaultLevel":2,"fontSize":19,"display":{"wrap":false,"lineNumbers":"absolute","activeLine":true,"whitespace":"off"}}"#;
    for input in [legacy, explicit] {
        fs::write(&path, input).unwrap();
        let loaded = load(dir.path()).unwrap();
        assert_eq!(loaded, preferences(2, 19));
        assert_eq!(serde_json::to_string(&loaded).unwrap(), legacy);
        assert_eq!(fs::read_to_string(&path).unwrap(), input);
        let ipc = ReaderSettings::from_input(serde_json::from_str(input).unwrap()).unwrap();
        assert_eq!(ipc, loaded);
        save(dir.path(), ipc).unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), legacy);
    }
}

#[test]
fn display_options_round_trip_and_reset_without_changing_reader_values() {
    use serde_json::json;
    let dir = tempdir().unwrap();
    for numbers in ["absolute", "relative", "off"] {
        for whitespace in ["off", "trailing", "all"] {
            let input = json!({"defaultLevel":4,"fontSize":12,"display":{
                "wrap":true,"lineNumbers":numbers,"activeLine":false,"whitespace":whitespace
            }});
            save(
                dir.path(),
                ReaderSettings::from_input(input.clone()).unwrap(),
            )
            .unwrap();
            assert_eq!(
                serde_json::to_value(load(dir.path()).unwrap()).unwrap(),
                input
            );
        }
    }
    save(dir.path(), preferences(4, 12)).unwrap();
    assert_eq!(
        fs::read_to_string(dir.path().join(FILE)).unwrap(),
        r#"{"defaultLevel":4,"fontSize":12}"#
    );
}

#[test]
fn rejects_malformed_display_in_both_ipc_and_storage() {
    use serde_json::json;
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let valid = json!({"wrap":false,"lineNumbers":"absolute","activeLine":true,"whitespace":"off"});
    let mut cases = vec![
        json!(null),
        json!({}),
        json!([false, "absolute", true, "off"]),
        json!("off"),
    ];
    for key in ["wrap", "lineNumbers", "activeLine", "whitespace"] {
        let mut partial = valid.clone();
        partial.as_object_mut().unwrap().remove(key);
        cases.push(partial);
    }
    for (key, value) in [
        ("wrap", json!(1)),
        ("activeLine", json!("true")),
        ("activeLine", json!(null)),
        ("lineNumbers", json!("Absolute")),
        ("lineNumbers", json!({"off":null})),
        ("whitespace", json!("visible")),
        ("whitespace", json!(false)),
        ("path", json!("unexpected")),
    ] {
        let mut display = valid.clone();
        display[key] = value;
        cases.push(display);
    }
    for display in cases {
        let input = json!({"defaultLevel":3,"fontSize":14,"display":display});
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

#[test]
fn duplicate_display_keys_on_disk_are_rejected() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let display = r#"{"wrap":true,"lineNumbers":"relative","activeLine":true,"whitespace":"all"}"#;
    for input in [
        format!(r#"{{"defaultLevel":3,"fontSize":14,"display":{display},"display":{display}}}"#),
        format!(r#"{{"defaultLevel":3,"fontSize":14,"display":{display}}}"#)
            .replace(r#""wrap":true"#, r#""wrap":true,"wrap":false"#),
    ] {
        fs::write(&path, &input).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
        assert_eq!(fs::read_to_string(&path).unwrap(), input);
    }
}

mod block_summaries;
mod block_treatment;
mod context_limit;
mod context_side;
mod cursor_style;
mod evidence_rows;
mod explanation_size;
mod focus_dimming;
mod local_completions;
mod peek_insights;
mod preview_lines;
pub(super) mod reading_keys;
mod reading_width;
mod smart_pairs;
mod symbol_breadcrumbs;
mod tab_widths;
mod tradeoff_hints;
mod typography;
