use super::storage::{MAX_BYTES, UNAVAILABLE};
use super::*;
use std::{fs, io::Read};
use tempfile::tempdir;

fn preferences(default_level: u8, font_size: u8) -> ReaderSettings {
    ReaderSettings {
        default_level,
        font_size,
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
fn saves_only_the_two_camel_case_integers_and_replaces_the_previous_file() {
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
fn ipc_accepts_only_the_named_integer_fields() {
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
