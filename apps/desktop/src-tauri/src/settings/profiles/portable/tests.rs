use super::*;
use crate::settings::tests::reading_keys::{custom, defaults};
use serde_json::json;
use std::{fs, path::Path};
use tempfile::tempdir;

fn profile() -> Value {
    json!({"name":"読書 📚","settings":{"defaultLevel":3,"fontSize":14}})
}

#[test]
fn dialogs_cancel_without_files_or_results() {
    assert!(import(|| None).unwrap().is_none());
    assert!(!export(profile(), || None).unwrap());
}

#[test]
fn legacy_and_complete_profiles_round_trip_without_other_state() {
    let dir = tempdir().unwrap();
    let full = json!({
        "name":"🦀".repeat(40),
        "settings":{
            "defaultLevel":1,"fontSize":24,"fontFamily":"monaco","lineSpacing":"compact",
            "ligatures":true,"smartPairs":true,"previewLines":1,"evidenceRows":3,"blockSummaries":false,"summaryPlacement":"inline",
            "contextSide":"left","explainStyle":"interactive","readingKeys":custom(),"explanationSize":12,
            "localCompletions":true,"symbolBreadcrumbs":true,"peekInsights":false,"tradeoffHints":false,
            "blockTreatment":"guides","focusDimming":"medium","contextLimitKiB":32,
            "display":{"wrap":true,"lineNumbers":"relative","activeLine":false,"whitespace":"all",
                "cursorStyle":"wide","readingWidth":100,"tabWidths":{"default":2,"python":8,"rust":4}}
        }
    });
    let mut file = profile();
    file["settings"]["summaryPlacement"] = json!("file");
    file["settings"]["evidenceRows"] = json!(0);
    for (index, expected) in [profile(), full, file].into_iter().enumerate() {
        let path = dir.path().join(format!("{index}.json"));
        assert!(export(expected.clone(), || Some(path.clone())).unwrap());
        let bytes = fs::read(&path).unwrap();
        assert_eq!(
            serde_json::from_slice::<Value>(&bytes).unwrap(),
            json!({"version":1,"profile":expected})
        );
        assert!(bytes.len() as u64 <= LIMIT);
        let loaded = import(|| Some(path.clone())).unwrap().unwrap();
        assert_eq!(json!(loaded), expected);
        assert_eq!(fs::read(&path).unwrap(), bytes);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), index + 1);
    }
}

#[test]
fn portable_defaults_serialize_like_a_legacy_profile() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("profile.json");
    let mut disabled = profile();
    disabled["settings"]["smartPairs"] = json!(false);
    disabled["settings"]["previewLines"] = json!(3);
    disabled["settings"]["evidenceRows"] = json!(5);
    disabled["settings"]["explainStyle"] = json!("editorial");
    disabled["settings"]["explanationSize"] = json!(13);
    disabled["settings"]["readingKeys"] = defaults();
    disabled["settings"]["blockTreatment"] = json!("minimal");
    assert!(export(disabled, || Some(path.clone())).unwrap());
    assert_eq!(
        serde_json::from_slice::<Value>(&fs::read(&path).unwrap()).unwrap(),
        json!({"version":1,"profile":profile()})
    );
    assert_eq!(json!(import(|| Some(path)).unwrap()), profile());
}

#[test]
fn invalid_profiles_reject_before_save_dialog_and_on_import() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("profile.json");
    for (pointer, value) in [
        ("/name", json!(" ")),
        ("/name", json!(" padded")),
        ("/name", json!("A\nB")),
        ("/name", json!("🦀".repeat(41))),
        ("/name", Value::Null),
        ("/settings", json!([3, 14])),
        ("/settings/defaultLevel", json!(5)),
        ("/settings/fontSize", json!(13.5)),
        ("/settings", json!({"fontSize":14})),
    ] {
        let mut bad = profile();
        *bad.pointer_mut(pointer).unwrap() = value;
        reject(&path, bad);
    }
    for (key, value) in [
        ("display", json!({"wrap":true})),
        (
            "display",
            json!({"wrap":true,"lineNumbers":"off","activeLine":false,"whitespace":"off","text":"source"}),
        ),
        ("contextLimitKiB", json!(12)),
        ("ligatures", json!(1)),
        ("smartPairs", json!("true")),
        ("smartPairs", Value::Null),
        ("previewLines", json!(6)),
        ("previewLines", json!("3")),
        ("previewLines", Value::Null),
        ("evidenceRows", json!(1)),
        ("evidenceRows", json!(0.0)),
        ("evidenceRows", json!("0")),
        ("evidenceRows", json!(6)),
        ("evidenceRows", json!("5")),
        ("evidenceRows", Value::Null),
        ("explanationSize", json!(11)),
        ("explanationSize", json!(21)),
        ("explanationSize", json!(13.5)),
        ("explanationSize", json!("13")),
        ("explanationSize", Value::Null),
        ("readingKeys", Value::Null),
        ("readingKeys", json!({"outline":"x"})),
        (
            "readingKeys",
            json!({"outline":"1","summary":"2","preview":"3","source":"4","nextBlock":"j","previousBlock":"k","browseBlocks":"j"}),
        ),
        ("fontFamily", json!("url")),
        ("lineSpacing", Value::Null),
        ("focusDimming", json!("high")),
        ("blockSummaries", json!("true")),
        ("tradeoffHints", json!(true)),
        ("tradeoffHints", json!("false")),
        ("tradeoffHints", Value::Null),
        ("peekInsights", json!(true)),
        ("peekInsights", json!("false")),
        ("peekInsights", Value::Null),
        ("localCompletions", json!(false)),
        ("localCompletions", json!("true")),
        ("localCompletions", Value::Null),
        ("symbolBreadcrumbs", json!(false)),
        ("symbolBreadcrumbs", json!("true")),
        ("symbolBreadcrumbs", Value::Null),
        ("summaryPlacement", json!("bottom")),
        ("summaryPlacement", json!({"inline":null})),
        ("summaryPlacement", json!({"file":null})),
        ("summaryPlacement", Value::Null),
        ("explainStyle", json!("Visual")),
        ("explainStyle", json!({"visual":null})),
        ("explainStyle", Value::Null),
        ("contextSide", json!("right")),
        ("contextSide", json!({"left":null})),
        ("contextSide", Value::Null),
        ("blockTreatment", json!("Document")),
        ("blockTreatment", json!({"minimal":null})),
        ("blockTreatment", Value::Null),
        ("theme", json!("dark")),
    ] {
        let mut bad = profile();
        bad["settings"][key] = value;
        reject(&path, bad);
    }
    let mut bad = profile();
    bad["path"] = json!("private");
    reject(&path, bad);
}

fn reject(path: &Path, value: Value) {
    assert!(export(value.clone(), || panic!("Invalid profile opened a dialog")).is_err());
    fs::write(path, json!({"version":1,"profile":value}).to_string()).unwrap();
    assert!(import(|| Some(path.into())).is_err());
}

#[test]
fn strict_version_object_keys_and_utf8_byte_limit() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("profile.JSON");
    let valid = json!({"version":1,"profile":profile()}).to_string();
    let padded = format!("{valid}{}", " ".repeat(LIMIT as usize - valid.len()));
    fs::write(&path, &padded).unwrap();
    assert_eq!(json!(import(|| Some(path.clone())).unwrap()), profile());
    for bytes in [
        format!("{padded} ").into_bytes(),
        valid
            .replace(
                r#""fontSize":14"#,
                r#""fontSize":14,"readingKeys":{"outline":"1","outline":"1","summary":"2","preview":"3","source":"4","nextBlock":"j","previousBlock":"k","browseBlocks":"b"}"#,
            )
            .into_bytes(),
        valid
            .replace(
                r#""fontSize":14"#,
                r#""fontSize":14,"explanationSize":12,"explanationSize":20"#,
            )
            .into_bytes(),
        valid
            .replace(
                r#""fontSize":14"#,
                r#""fontSize":14,"evidenceRows":3,"evidenceRows":5"#,
            )
            .into_bytes(),
        valid
            .replace(
                r#""fontSize":14"#,
                r#""fontSize":14,"previewLines":2,"previewLines":4"#,
            )
            .into_bytes(),
        valid
            .replace(
                r#""fontSize":14"#,
                r#""fontSize":14,"blockTreatment":"guides","blockTreatment":"document""#,
            )
            .into_bytes(),
        valid
            .replace(
                r#""fontSize":14"#,
                r#""fontSize":14,"contextSide":"left","contextSide":"left""#,
            )
            .into_bytes(),
        valid
            .replace(
                r#""fontSize":14"#,
                r#""fontSize":14,"summaryPlacement":"inline","summaryPlacement":"inline""#,
            )
            .into_bytes(),
        valid
            .replace(
                r#""fontSize":14"#,
                r#""fontSize":14,"symbolBreadcrumbs":true,"symbolBreadcrumbs":true"#,
            )
            .into_bytes(),
        valid
            .replace(
                r#""fontSize":14"#,
                r#""fontSize":14,"peekInsights":false,"peekInsights":false"#,
            )
            .into_bytes(),
        valid
            .replace(
                r#""fontSize":14"#,
                r#""fontSize":14,"tradeoffHints":false,"tradeoffHints":false"#,
            )
            .into_bytes(),
        valid
            .replace(
                r#""fontSize":14"#,
                r#""fontSize":14,"localCompletions":true,"localCompletions":true"#,
            )
            .into_bytes(),
        vec![0xff],
        vec![0],
        profile().to_string().into_bytes(),
        json!({"version":2,"profile":profile()})
            .to_string()
            .into_bytes(),
        json!({"version":1,"profile":profile(),"revision":"private"})
            .to_string()
            .into_bytes(),
        format!("[1,{}]", profile()).into_bytes(),
        valid
            .replace("\"version\":1", "\"version\":1,\"version\":1")
            .into_bytes(),
        valid
            .replace("\"fontSize\":14", "\"fontSize\":14,\"fontSize\":14")
            .into_bytes(),
    ] {
        fs::write(&path, &bytes).unwrap();
        assert!(import(|| Some(path.clone())).is_err());
        assert_eq!(fs::read(&path).unwrap(), bytes);
    }
}

#[test]
fn export_never_clobbers_and_both_directions_reject_wrong_paths() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("existing.json");
    fs::write(&path, "original").unwrap();
    assert!(export(profile(), || Some(path.clone())).is_err());
    assert_eq!(fs::read_to_string(path).unwrap(), "original");
    fs::create_dir(dir.path().join("folder.json")).unwrap();
    for name in [
        "folder.json",
        "other.txt",
        "missing/profile.json",
        "folder.json/../outside.json",
    ] {
        let path = dir.path().join(name);
        assert!(export(profile(), || Some(path.clone())).is_err());
        assert!(import(|| Some(path)).is_err());
    }
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 2);
}

#[cfg(unix)]
#[test]
fn links_redirected_parents_and_special_files_are_rejected() {
    use std::os::unix::{fs::symlink, net::UnixListener};
    let dir = tempdir().unwrap();
    let root = dir.path();
    let source = root.join("profile.json");
    export(profile(), || Some(source.clone())).unwrap();
    symlink(&source, root.join("linked.json")).unwrap();
    symlink(root, root.join("redirected")).unwrap();
    symlink(root.join("absent"), root.join("dangling.json")).unwrap();
    let _socket = UnixListener::bind(root.join("socket.json")).unwrap();
    for name in [
        "linked.json",
        "redirected/profile.json",
        "dangling.json",
        "socket.json",
    ] {
        assert!(import(|| Some(root.join(name))).is_err());
    }
    for name in ["redirected/new.json", "dangling.json"] {
        assert!(export(profile(), || Some(root.join(name))).is_err());
    }
    fs::hard_link(source, root.join("hard.json")).unwrap();
    assert!(import(|| Some(root.join("hard.json"))).is_err());
    assert!(!root.join("new.json").exists());
    assert!(!root.join("absent").exists());
}

#[test]
fn portable_display_rejects_duplicates_and_invalid_values() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("tabs.json");
    let mut value = profile();
    value["settings"]["display"] = json!({
        "wrap":false,"lineNumbers":"absolute","activeLine":true,"whitespace":"off",
        "cursorStyle":"underline","readingWidth":80,"tabWidths":{"rust":2}
    });
    let valid = json!({"version":1,"profile":value}).to_string();
    for raw in [
        valid.replace(
            r#""cursorStyle":"underline""#,
            r#""cursorStyle":"underline","cursorStyle":"wide""#,
        ),
        valid.replace(
            r#""readingWidth":80"#,
            r#""readingWidth":80,"readingWidth":100"#,
        ),
        valid.replace(r#""rust":2"#, r#""rust":2,"rust":4"#),
        valid.replace(r#""tabWidths":"#, r#""tabWidths":{},"tabWidths":"#),
    ] {
        fs::write(&path, &raw).unwrap();
        assert!(import(|| Some(path.clone())).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), raw);
    }
    for style in [Value::Null, json!("block"), json!({"wide":null})] {
        let mut bad = value.clone();
        bad["settings"]["display"]["cursorStyle"] = style;
        reject(&path, bad);
    }
    for width in [Value::Null, json!("80"), json!(90)] {
        let mut bad = value.clone();
        bad["settings"]["display"]["readingWidth"] = width;
        reject(&path, bad);
    }
    for widths in [
        Value::Null,
        json!([]),
        json!({"go":2}),
        json!({"default":"8"}),
    ] {
        value["settings"]["display"]["tabWidths"] = widths;
        reject(&path, value.clone());
    }
}
