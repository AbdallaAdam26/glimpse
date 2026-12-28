use super::*;
use serde_json::{Value, json, to_value};
use std::{fs, io::Read};
use tempfile::tempdir;

fn defaults() -> Value {
    json!({"mode":"dark", "dark":{}, "light":{}})
}

#[test]
fn defaults_do_not_create_files_and_reader_preferences_stay_independent() {
    let root = tempdir().unwrap();
    let dir = root.path().join("app");
    assert_eq!(to_value(load(&dir).unwrap()).unwrap(), defaults());
    assert!(!dir.exists());
    let reader =
        crate::settings::ReaderSettings::from_input(json!({"defaultLevel":2,"fontSize":18}))
            .unwrap();
    crate::settings::save(&dir, reader).unwrap();
    assert_eq!(to_value(load(&dir).unwrap()).unwrap(), defaults());
    let value = json!({"mode":"system","dark":{"bg":"#AbC012"},"light":{"activePath":"#ffffff"}});
    save(&dir, value.clone()).unwrap();
    assert_eq!(to_value(load(&dir).unwrap()).unwrap(), value);
    let mut previous = fs::File::open(dir.join(FILE)).unwrap();
    save(&dir, defaults()).unwrap();
    let mut old = String::new();
    previous.read_to_string(&mut old).unwrap();
    assert_eq!(serde_json::from_str::<Value>(&old).unwrap(), value);
    assert_eq!(to_value(load(&dir).unwrap()).unwrap(), defaults());
    assert_eq!(
        to_value(crate::settings::load(&dir).unwrap()).unwrap(),
        json!({"defaultLevel":2,"fontSize":18})
    );
    assert_eq!(fs::read_dir(&dir).unwrap().count(), 2);
}

#[test]
fn full_palettes_and_styles_fit_and_round_trip() {
    let dir = tempdir().unwrap();
    let mut value = defaults();
    value["mode"] = json!("light");
    for key in COLOR_ONLY_KEYS.iter().chain(styles::CODE_KEYS) {
        value["dark"][key] = json!("#012AbC");
        value["light"][key] = json!("#def345");
    }
    for key in styles::CODE_KEYS {
        value["darkStyles"][key] = json!({"bold":true,"italic":false});
        value["lightStyles"][key] = json!({"bold":false,"italic":true});
    }
    save(dir.path(), value.clone()).unwrap();
    assert_eq!(to_value(load(dir.path()).unwrap()).unwrap(), value);
}

#[test]
fn sparse_styles_round_trip_and_absent_fields_stay_absent() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let mut legacy = defaults();
    legacy["dark"] =
        json!({"comment":"#aAbBcC","type":"#112233","variable":"#445566","ink":"#778899"});
    let mut personalized = legacy.clone();
    personalized["lightStyles"] =
        json!({"type":{"bold":true,"italic":false},"variable":{"bold":false,"italic":true}});
    fs::write(&path, serde_json::to_vec(&legacy).unwrap()).unwrap();
    assert_eq!(to_value(load(dir.path()).unwrap()).unwrap(), legacy);
    let mut dark = legacy.clone();
    dark["darkStyles"] = json!({"comment":{"bold":false,"italic":false}});
    let mut light = legacy.clone();
    light["lightStyles"] = json!({"function":{"bold":true,"italic":true}});
    let mut empty = legacy.clone();
    empty["lightStyles"] = json!({});
    let mut sparse = personalized.clone();
    sparse["dark"]["explanation"] = json!("#aB43cD");
    sparse["light"]["strength"] = json!("#008811");
    sparse["light"]["tradeoff"] = json!("#d04F20");
    sparse["light"]["parameter"] = json!("#aAbBcC");
    sparse["darkStyles"] = json!({"class":{"bold":false,"italic":false}});
    sparse["lightStyles"]["punctuation"] = json!({"bold":true,"italic":true});
    for value in [dark, light, empty, sparse, personalized, legacy] {
        save(dir.path(), value.clone()).unwrap();
        let stored: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(stored, value);
        assert_eq!(to_value(load(dir.path()).unwrap()).unwrap(), value);
    }
}

#[test]
fn invalid_ipc_and_disk_values_leave_existing_bytes_intact() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let mut cases = vec![
        Value::Null,
        json!(["dark", {}, {}]),
        json!({}),
        json!({"mode":"dark","dark":{}}),
        json!({"mode":"dark","dark":{},"light":{},"path":"x"}),
        json!({"mode":"dark","dark":[],"light":{}}),
        json!({"mode":"dark","dark":{},"light":null}),
        json!({"mode":"auto","dark":{},"light":{}}),
        json!({"mode":"light","dark":{"class":"#abc"},"light":{}}),
        json!({"mode":"dark","dark":{},"light":{"parameter":null}}),
        json!({"mode":"dark","dark":{"punctuation":"#123456ff"},"light":{}}),
        json!({"mode":"dark","dark":{"parameters":"#123456"},"light":{}}),
        json!({"mode":{"dark":null},"dark":{},"light":{}}),
        json!({"mode":"light","dark":{"node_bg":"#abcd12"},"light":{}}),
    ];
    for key in ["explanation", "strength", "tradeoff"] {
        for color in [
            Value::Null,
            json!("#abc"),
            json!("#abcdef00"),
            json!("#GGFFFF"),
        ] {
            cases.push(json!({"mode":"system","dark":{(key):color},"light":{}}));
        }
        for field in ["darkStyles", "lightStyles"] {
            let mut draft = defaults();
            draft[field][key] = json!({"bold":true,"italic":false});
            cases.push(draft);
        }
    }
    for field in ["darkStyles", "lightStyles"] {
        for styles in [
            Value::Null,
            json!([]),
            json!(false),
            json!({"bg":{"bold":true,"italic":true}}),
            json!({"nodeLabel":{"bold":true,"italic":true}}),
            json!({"Keyword":{"bold":true,"italic":true}}),
            json!({"Classes":{"bold":true,"italic":false}}),
            json!({"class":{"bold":true}}),
            json!({"parameter":{"bold":false,"italic":"true"}}),
            json!({"punctuation":{"bold":true,"italic":true,"extra":false}}),
            json!({"type":null}),
            json!({"type":[true,false]}),
            json!({"type":{}}),
            json!({"type":{"bold":true}}),
            json!({"type":{"italic":false}}),
            json!({"type":{"bold":"true","italic":false}}),
            json!({"type":{"bold":true,"italic":1}}),
            json!({"type":{"bold":false,"italic":null}}),
            json!({"type":{"bold":true,"italic":false,"color":"#abcdef"}}),
        ] {
            let mut value = defaults();
            value[field] = styles;
            cases.push(value);
        }
    }
    for color in [
        Value::Null,
        json!(12),
        json!(false),
        json!([]),
        json!({}),
        json!(""),
        json!("abcdef"),
        json!("#abc"),
        json!("#112233FF"),
        json!("#gg0000"),
        json!("#112233\n"),
        json!("＃1234"),
        json!("a".repeat(5000)),
    ] {
        cases.push(json!({"mode":"system","dark":{},"light":{"ink":color}}));
    }
    save(dir.path(), defaults()).unwrap();
    let original = fs::read(&path).unwrap();
    for case in &cases {
        assert_eq!(save(dir.path(), case.clone()), Err(INVALID), "{case}");
        assert_eq!(fs::read(&path).unwrap(), original);
    }
    for case in cases {
        let bytes = serde_json::to_vec(&case).unwrap();
        fs::write(&path, &bytes).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID), "{case}");
        assert_eq!(fs::read(&path).unwrap(), bytes);
    }
}

#[test]
fn rejects_duplicate_fields_invalid_bytes_and_oversized_files() {
    let dir = tempdir().unwrap();
    let path = dir.path().join(FILE);
    let mut bytes = serde_json::to_vec(&defaults()).unwrap();
    bytes.resize(storage::MAX_BYTES as usize, b' ');
    fs::write(&path, &bytes).unwrap();
    assert_eq!(load(dir.path()).unwrap(), Appearance::default());
    bytes.push(b' ');
    for input in [
        &bytes[..],
        b"{",
        b"{\xff}",
        br#"{"mode":"dark","dark":{},"light":{},"darkStyles":{},"darkStyles":{}}"#,
        br#"{"mode":"dark","dark":{},"light":{},"lightStyles":{"type":{"bold":true,"italic":true},"\u0074ype":{"bold":false,"italic":false}}}"#,
        br#"{"mode":"dark","dark":{},"light":{},"darkStyles":{"comment":{"bold":false,"italic":true,"bold":true}}}"#,
        br#"{"mode":"light","mode":"dark","dark":{},"light":{}}"#,
        br#"{"mode":"dark","dark":{},"dark":{},"light":{}}"#,
        br##"{"mode":"dark","dark":{},"light":{"bg":"#000000","\u0062g":"#FFFFFF"}}"##,
    ] {
        fs::write(&path, input).unwrap();
        assert_eq!(load(dir.path()), Err(INVALID));
        assert_eq!(fs::read(&path).unwrap(), input);
    }
    save(dir.path(), defaults()).unwrap();
    assert_eq!(load(dir.path()).unwrap(), Appearance::default());
}

fn refuses(dir: &Path) {
    assert_eq!(load(dir), Err(storage::UNAVAILABLE));
    assert_eq!(save(dir, defaults()), Err(storage::UNAVAILABLE));
}

#[test]
fn rejects_unsafe_storage_and_preserves_linked_bytes() {
    let root = tempdir().unwrap();
    let path = root.path().join(FILE);
    let other = root.path().join("other");
    fs::write(&other, "unchanged").unwrap();
    refuses(&other);
    fs::hard_link(&other, &path).unwrap();
    refuses(root.path());
    assert_eq!(fs::read_to_string(&other).unwrap(), "unchanged");
    let dir = root.path().join("app");
    fs::create_dir_all(dir.join(FILE)).unwrap();
    refuses(&dir);
    refuses(&dir.join("../nested"));
}

#[cfg(unix)]
#[test]
fn rejects_redirected_files_and_directories_before_creating_children() {
    use std::os::unix::fs::symlink;
    let root = tempdir().unwrap();
    let real = root.path().join("real");
    let alias = root.path().join("alias");
    fs::create_dir(&real).unwrap();
    symlink(&real, &alias).unwrap();
    refuses(&alias);
    refuses(&alias.join("app"));
    symlink(real.join(FILE), root.path().join(FILE)).unwrap();
    refuses(root.path());
    assert_eq!(fs::read_dir(&real).unwrap().count(), 0);
}

#[test]
fn storage_rejects_oversized_writes_before_replacement() {
    let dir = tempdir().unwrap();
    save(dir.path(), defaults()).unwrap();
    let too_large = "x".repeat(storage::MAX_BYTES as usize);
    assert!(storage::save(dir.path(), FILE, &too_large).is_err());
    assert_eq!(load(dir.path()).unwrap(), Appearance::default());
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
}
