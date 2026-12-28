use super::*;
use crate::settings::appearance;
use serde_json::json;
use std::fs;
use tempfile::tempdir;

fn styled() -> Value {
    json!({
        "mode":"system",
        "dark":{"keyword":"#AbC123","diagramBg":"#000000","explanation":"#Aa12Bc"},
        "light":{"accent":"#09abEF","strength":"#117740","tradeoff":"#cf5A17"},
        "darkStyles":{"keyword":{"bold":true,"italic":false}},
        "lightStyles":{"comment":{"bold":false,"italic":true}}
    })
}

#[test]
fn cancellation_and_round_trips_leave_settings_and_existing_files_unchanged() {
    let dir = tempdir().unwrap();
    let root = dir.path();
    let saved = json!({"mode":"light","dark":{},"light":{}});
    appearance::save(root, saved.clone()).unwrap();
    assert!(import(|| None).unwrap().is_none());
    assert!(!export(styled(), || None).unwrap());
    let mut extended = styled();
    for key in ["class", "parameter", "punctuation"] {
        extended["dark"][key] = json!("#aBc123");
        extended["lightStyles"][key] = json!({"bold":true,"italic":false});
    }
    for (i, draft) in [json!(Appearance::default()), styled(), extended]
        .into_iter()
        .enumerate()
    {
        let path = root.join(format!("theme-{i}.JSON"));
        assert!(export(draft.clone(), || Some(path.clone())).unwrap());
        let bytes = fs::read(&path).unwrap();
        assert_eq!(
            serde_json::from_slice::<Value>(&bytes).unwrap(),
            json!({"version":1,"appearance":draft})
        );
        assert_eq!(
            json!(import(|| Some(path.clone())).unwrap().unwrap()),
            draft
        );
        assert!(export(saved.clone(), || Some(path.clone())).is_err());
        assert_eq!(fs::read(path).unwrap(), bytes);
        assert_eq!(json!(appearance::load(root).unwrap()), saved);
    }
    assert_eq!(fs::read_dir(root).unwrap().count(), 4);
}

#[test]
fn invalid_drafts_fail_on_import_and_before_export_dialog() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("theme.json");
    let reject = |draft: Value| {
        assert!(export(draft.clone(), || panic!("Unexpected dialog")).is_err());
        fs::write(&path, json!({"version":1,"appearance":draft}).to_string()).unwrap();
        assert!(import(|| Some(path.clone())).is_err());
    };
    reject(json!(["dark", {}, {}]));
    reject(json!({"mode":"dark","dark":{}}));
    for key in ["explanation", "strength", "tradeoff"] {
        let mut draft = styled();
        draft["light"][key] = json!("#12345678");
        reject(draft);
        for field in ["darkStyles", "lightStyles"] {
            let mut draft = styled();
            draft[field][key] = json!({"bold":false,"italic":true});
            reject(draft);
        }
    }
    for (key, value) in [
        ("mode", json!("auto")),
        ("source", json!("private")),
        ("light", json!({"unknown":"#112233"})),
        ("dark", json!({"keyword":"#abc"})),
        ("light", json!({"class":"#1234"})),
        ("dark", json!({"punctuation":null})),
        ("darkStyles", json!({"parameter":{"italic":true}})),
        (
            "lightStyles",
            json!({"punctuation":{"bold":1,"italic":false}}),
        ),
        ("lightStyles", Value::Null),
        ("darkStyles", json!({"bg":{"bold":true,"italic":false}})),
        ("darkStyles", json!({"keyword":{"bold":true}})),
        ("lightStyles", json!({"comment":{"bold":0,"italic":false}})),
        (
            "darkStyles",
            json!({"keyword":{"bold":true,"italic":false,"extra":true}}),
        ),
    ] {
        let mut draft = styled();
        draft[key] = value;
        reject(draft);
    }
}

#[test]
fn strict_envelope_duplicate_keys_and_exact_byte_cap() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("theme.json");
    let valid = json!({"version":1,"appearance":styled()}).to_string();
    let padded = format!("{valid}{}", " ".repeat(LIMIT as usize - valid.len()));
    fs::write(&path, &padded).unwrap();
    assert_eq!(json!(import(|| Some(path.clone())).unwrap()), styled());
    for bytes in [
        format!("{padded} ").into_bytes(),
        vec![0xff],
        vec![0],
        b"{".to_vec(),
        styled().to_string().into_bytes(),
        format!("[1,{}]", styled()).into_bytes(),
        valid.replace("\"version\":1", "\"version\":2").into_bytes(),
        valid
            .replace("\"version\":1", "\"version\":1.0")
            .into_bytes(),
        valid
            .replace("\"version\":1", "\"version\":1,\"path\":\"private\"")
            .into_bytes(),
        valid
            .replace("\"version\":1", "\"version\":1,\"version\":1")
            .into_bytes(),
        valid
            .replace("\"bold\":true", "\"bold\":true,\"bold\":false")
            .into_bytes(),
        valid
            .replace("\"accent\":", "\"accent\":\"#FFFFFF\",\"accent\":")
            .into_bytes(),
        valid
            .replace("\"strength\":", "\"strength\":\"#112233\",\"strength\":")
            .into_bytes(),
    ] {
        fs::write(&path, &bytes).unwrap();
        assert!(import(|| Some(path.clone())).is_err());
        assert_eq!(fs::read(&path).unwrap(), bytes);
    }
}

#[cfg(unix)]
#[test]
fn rejects_links_and_redirected_destinations() {
    use std::os::unix::fs::symlink;
    let dir = tempdir().unwrap();
    let root = dir.path();
    let source = root.join("theme.json");
    export(styled(), || Some(source.clone())).unwrap();
    symlink(&source, root.join("link.json")).unwrap();
    symlink(root, root.join("redirected")).unwrap();
    assert!(import(|| Some(root.join("link.json"))).is_err());
    assert!(import(|| Some(root.join("redirected/theme.json"))).is_err());
    assert!(export(styled(), || Some(root.join("redirected/new.json"))).is_err());
    assert!(!root.join("new.json").exists());
    fs::hard_link(source, root.join("hard.json")).unwrap();
    assert!(import(|| Some(root.join("hard.json"))).is_err());
}
