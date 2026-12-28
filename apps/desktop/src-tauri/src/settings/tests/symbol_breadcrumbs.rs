use super::*;
use serde_json::json;

#[test]
fn legacy_settings_disable_breadcrumbs_and_omission_resets_them() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let legacy = json!({"defaultLevel":2,"fontSize":16,"blockSummaries":false});
    fs::write(&path, legacy.to_string()).unwrap();
    let original = load(dir.path()).unwrap();
    assert_eq!(json!(original), legacy);

    let mut enabled = legacy.clone();
    enabled["symbolBreadcrumbs"] = json!(true);
    save(
        dir.path(),
        ReaderSettings::from_input(enabled.clone()).unwrap(),
    )
    .unwrap();
    assert_eq!(json!(load(dir.path()).unwrap()), enabled);

    save(dir.path(), original).unwrap();
    assert_eq!(
        serde_json::from_slice::<serde_json::Value>(&fs::read(path).unwrap()).unwrap(),
        legacy
    );
}

#[test]
fn only_literal_true_is_valid_when_present() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    for value in [
        json!(false),
        json!(null),
        json!("true"),
        json!(1),
        json!([true]),
        json!({}),
    ] {
        let input = json!({"defaultLevel":3,"fontSize":14,"symbolBreadcrumbs":value});
        fs::write(&path, input.to_string()).unwrap();
        assert_eq!(ReaderSettings::from_input(input), Err(INVALID));
        assert_eq!(load(dir.path()), Err(INVALID));
    }
    fs::write(
        path,
        r#"{"defaultLevel":3,"fontSize":14,"symbolBreadcrumbs":true,"symbolBreadcrumbs":true}"#,
    )
    .unwrap();
    assert_eq!(load(dir.path()), Err(INVALID));
}
