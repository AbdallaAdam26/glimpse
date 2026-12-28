use super::*;

#[test]
fn replacement_root_is_a_different_store_and_workspace_overlap_fails() {
    let mut f = Fixture::new();
    let saved = f.save(&f.load().revision, pins()).unwrap();
    assert!(access(&f.workspace, &f.id, &f.root, None).is_err());
    let old = f.root.with_file_name("old");
    fs::rename(&f.root, &old).unwrap();
    fs::create_dir(&f.root).unwrap();
    fs::write(f.root.join("other"), "new").unwrap();
    assert!(access(&f.workspace, &f.id, &f.data, None).is_err());
    assert!(f.save(&saved.revision, json!([])).is_err());
    f.id = f
        .workspace
        .select(Some(f.root.clone()))
        .unwrap()
        .unwrap()
        .id;
    assert!(f.load().pins.is_empty());
    assert!(f.save(&saved.revision, json!([])).is_err());
}

#[test]
fn invalid_shapes_positions_and_unsafe_names_cannot_replace_valid_pins() {
    let f = Fixture::new();
    let saved = f.save(&f.load().revision, pins()).unwrap();
    for value in [
        json!({}),
        json!([["other"]]),
        json!([{"path":"other","text":"code"}]),
        json!([{"path":"other"},{"path":"other"}]),
        json!([{"path":"other","position":null}]),
        json!([{"path":"other","position":[1,2,3]}]),
        json!([{"path":"other","position":{"line":1,"column":2,"level":1,"extra":0}}]),
    ] {
        assert!(f.save(&saved.revision, value).is_err());
    }
    for path in [
        "",
        "/tmp/a",
        "..",
        "../a",
        "src//x",
        "src/./x",
        "a\\b",
        "a:stream",
        ".env",
        "credentials.json",
        "id_rsa",
        "private/key",
        "a\nb",
    ] {
        assert!(f.save(&saved.revision, json!([{"path":path}])).is_err());
    }
    for (field, n) in [
        ("line", json!(0)),
        ("column", json!(0)),
        ("line", json!(-1)),
        ("column", json!(MAX_SAFE + 1)),
        ("level", json!(5)),
        ("level", json!(0)),
        ("level", json!(2.5)),
    ] {
        let mut bad = pins();
        bad[0]["position"][field] = n;
        assert!(f.save(&saved.revision, bad).is_err());
    }
    assert_eq!(json!(f.load()), json!(saved));
}

#[test]
fn malformed_records_and_rule_errors_leave_storage_untouched() {
    let f = Fixture::new();
    let saved = f.save(&f.load().revision, pins()).unwrap();
    let record = f.record();
    let raw = fs::read_to_string(&record).unwrap();
    fs::write(f.root.join(".glimpseignore"), "!invalid").unwrap();
    assert!(access(&f.workspace, &f.id, &f.data, None).is_err());
    assert!(f.save(&saved.revision, pins()).is_err());
    assert_eq!(fs::read_to_string(&record).unwrap(), raw);
    fs::write(f.root.join(".glimpseignore"), "").unwrap();
    for damaged in [
        raw.replace(record.file_name().unwrap().to_str().unwrap(), "other"),
        raw.replace("\"level\":2", "\"level\":2,\"level\":3"),
        raw.replace("src/例.ts", "../example"),
        raw.replace("\"other\"", "\"other\",\"position\":null"),
        format!("{raw}{}", " ".repeat(128 * 1024)),
    ] {
        fs::write(&record, &damaged).unwrap();
        assert!(access(&f.workspace, &f.id, &f.data, None).is_err());
        assert!(f.save(&saved.revision, json!([])).is_err());
        assert_eq!(fs::read_to_string(&record).unwrap(), damaged);
    }
}

#[cfg(unix)]
#[test]
fn linked_paths_and_special_files_are_never_returned_or_saved() {
    use std::os::unix::fs::symlink;
    let f = Fixture::new();
    let saved = f.save(&f.load().revision, pins()).unwrap();
    let outside = f.root.with_file_name("outside");
    fs::rename(f.root.join("src"), &outside).unwrap();
    symlink(outside, f.root.join("src")).unwrap();
    fs::hard_link(f.root.join("other"), f.root.join("alias")).unwrap();
    symlink(f.root.join("other"), f.root.join("redirect")).unwrap();
    fs::create_dir(f.root.join("folder")).unwrap();
    fs::File::create(f.root.join("large"))
        .unwrap()
        .set_len(glimpse_core::SOURCE_LIMIT + 1)
        .unwrap();
    assert!(f.load().pins.is_empty());
    let mut requested = pins();
    for path in ["alias", "redirect", "folder", "large"] {
        requested.as_array_mut().unwrap().push(json!({"path":path}));
    }
    assert!(f.save(&saved.revision, requested).unwrap().pins.is_empty());
    assert!(f.load().pins.is_empty());
}

#[cfg(unix)]
#[test]
fn redirected_or_public_pin_storage_is_rejected() {
    use std::os::unix::fs::{MetadataExt, PermissionsExt, symlink};
    let f = Fixture::new();
    let saved = f.save(&f.load().revision, pins()).unwrap();
    let record = f.record();
    for path in [record.as_path(), record.parent().unwrap()] {
        assert_eq!(fs::metadata(path).unwrap().mode() & 0o077, 0);
    }
    let original = record.with_extension("backup");
    fs::rename(&record, &original).unwrap();
    symlink(&original, &record).unwrap();
    assert!(access(&f.workspace, &f.id, &f.data, None).is_err());
    assert!(f.save(&saved.revision, json!([])).is_err());
    fs::rename(&record, record.with_extension("alias")).unwrap();
    fs::rename(&original, &record).unwrap();
    fs::set_permissions(&record, fs::Permissions::from_mode(0o644)).unwrap();
    assert!(access(&f.workspace, &f.id, &f.data, None).is_err());
    assert!(f.save(&saved.revision, json!([])).is_err());
}
