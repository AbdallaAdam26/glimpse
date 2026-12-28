mod export;
mod failures;
mod python;
use super::*;
use serde_json::{json, to_value};
use sha2::Digest;
use std::{fs, path::PathBuf};
use tempfile::{TempDir, tempdir};

fn note(index: usize) -> Value {
    json!({
        "id":format!("12345678-1234-4123-8123-{index:012x}"),
        "kind":(["note","question","bookmark"][index % 3]),
        "body":"One\nTwo",
        "anchor":{"line":1,"excerpt":"fn task()","symbol":"","fingerprint":"09abcdef"}
    })
}

struct Fixture {
    _root: TempDir,
    data: PathBuf,
    path: String,
    session: Session,
}

impl Fixture {
    fn new() -> Self {
        Self::with_source("fixture.ts", "source omitted")
    }

    fn with_source(name: &str, source: &str) -> Self {
        let root = tempdir().unwrap();
        let data = root.path().join("local");
        let file = root.path().join(name);
        fs::write(&file, source).unwrap();
        let path = file.canonicalize().unwrap().to_str().unwrap().to_owned();
        let mut session = Session::default();
        session.open(Some(file)).unwrap();
        Self {
            _root: root,
            data,
            path,
            session,
        }
    }

    fn load(&self) -> io::Result<Snapshot> {
        access(&self.session, &self.path, &self.data, None, None)
    }

    fn save(&self, rev: &str, notes: Value) -> io::Result<Snapshot> {
        access(
            &self.session,
            &self.path,
            &self.data,
            None,
            Some(Update {
                revision: rev.into(),
                notes,
            }),
        )
    }

    fn record(&self) -> PathBuf {
        self.data.join(".notes-v1").join(format!(
            "{}.json",
            hex::encode(sha2::Sha256::digest(self.path.as_bytes()))
        ))
    }
}

#[test]
fn persists_only_notes_and_preserves_grants_across_document_saves() {
    let mut f = Fixture::new();
    let first = f.load().unwrap();
    assert!(first.notes.is_empty());
    assert!(!f.data.exists());
    let notes = json!([note(0), note(1), note(2)]);
    let saved = f.save(&first.revision, notes.clone()).unwrap();
    assert_eq!(to_value(&saved.notes).unwrap(), notes);
    let raw = fs::read_to_string(f.record()).unwrap();
    assert!(!raw.contains("source omitted") && !raw.contains("fixture.ts"));
    assert!(f.session.list_history(&f.path).unwrap().is_empty());
    f.session
        .save(&f.path, "source omitted", "changed".into())
        .unwrap();
    assert_eq!(f.load().unwrap().revision, saved.revision);
    assert_eq!(f.session.list_history(&f.path).unwrap().len(), 1);
    f.session = Session::default();
    f.session.open(Some(f.path.clone().into())).unwrap();
    assert_eq!(
        to_value(f.load().unwrap()).unwrap(),
        to_value(saved).unwrap()
    );
}

#[test]
fn rejects_inactive_replaced_and_aliased_files_and_isolates_same_names() {
    let mut f = Fixture::new();
    let first = f.load().unwrap();
    let saved = f.save(&first.revision, json!([note(0)])).unwrap();
    let sibling = f.data.join("other/fixture.ts");
    fs::create_dir_all(sibling.parent().unwrap()).unwrap();
    fs::write(&sibling, "other").unwrap();
    let other = sibling.canonicalize().unwrap().to_str().unwrap().to_owned();
    for path in [
        &other,
        &f.path.replace("fixture.ts", "./fixture.ts"),
        "../fixture.ts",
    ] {
        assert!(access(&f.session, path, &f.data, None, None).is_err());
    }
    f.session.open(Some(sibling)).unwrap();
    assert!(f.load().is_err());
    assert!(f.save(&saved.revision, json!([])).is_err());
    let original = std::mem::replace(&mut f.path, other);
    let second = f.load().unwrap();
    assert!(second.notes.is_empty());
    assert_ne!(second.revision, first.revision);
    assert!(f.save(&first.revision, json!([])).is_err());
    f.save(&second.revision, json!([note(1)])).unwrap();
    f.path = original;
    f.session.open(Some(f.path.clone().into())).unwrap();
    assert_eq!(f.load().unwrap().revision, saved.revision);
    fs::rename(&f.path, f.data.join("moved")).unwrap();
    fs::write(&f.path, "replacement").unwrap();
    assert!(f.load().is_err());
    assert!(f.save(&saved.revision, json!([])).is_err());
}

#[test]
fn stale_revisions_fail_even_after_clearing_and_restoring_notes() {
    let f = Fixture::new();
    let empty = f.load().unwrap();
    let first = f.save(&empty.revision, json!([note(1)])).unwrap();
    assert!(f.save(&empty.revision, json!([])).is_err());
    let cleared = f.save(&first.revision, json!([])).unwrap();
    assert_ne!(cleared.revision, empty.revision);
    let restored = f.save(&cleared.revision, json!([note(1)])).unwrap();
    assert_ne!(restored.revision, first.revision);
    assert!(f.save(&first.revision, json!([])).is_err());
    assert_eq!(f.load().unwrap().revision, restored.revision);
}

#[test]
fn exact_unicode_and_count_limits_round_trip() {
    let f = Fixture::new();
    let mut items: Vec<_> = (0..200).map(note).collect();
    for item in &mut items {
        item["body"] = json!("🧭".repeat(4000));
        item["anchor"]["excerpt"] = json!("🦀".repeat(240));
        item["anchor"]["symbol"] = json!("界".repeat(128));
        item["anchor"]["fingerprint"] = json!("a".repeat(64));
    }
    let rev = f.load().unwrap().revision;
    f.save(&rev, json!(items)).unwrap();
    assert_eq!(to_value(f.load().unwrap().notes).unwrap(), json!(items));
    items.push(note(200));
    assert!(model::input(Value::Array(items)).is_err());
}

#[test]
fn invalid_input_never_replaces_valid_notes() {
    let f = Fixture::new();
    let rev = f
        .save(&f.load().unwrap().revision, json!([note(0)]))
        .unwrap()
        .revision;
    let mut bad = vec![
        Value::Null,
        json!({}),
        json!([note(0), note(0)]),
        json!([[]]),
        json!([null]),
    ];
    for (field, value) in [
        ("id", json!("foo")),
        ("id", json!("12345678-1234-1123-8123-123456789abc")),
        ("id", json!("12345678-1234-4123-7123-123456789abc")),
        ("kind", json!("other")),
        ("body", Value::Null),
        ("body", json!("🧭".repeat(4001))),
        ("source", json!("extra")),
        ("anchor", json!([1, "", "", "12345678"])),
    ] {
        let mut item = note(0);
        item[field] = value;
        bad.push(json!([item]));
    }
    for (field, value) in [
        ("line", json!(0)),
        ("line", json!(-1)),
        ("line", json!(1.2)),
        ("line", json!("1")),
        ("excerpt", json!("a\nb")),
        ("excerpt", json!("a\rb")),
        ("excerpt", json!("a\u{2028}b")),
        ("excerpt", json!("x".repeat(241))),
        ("symbol", json!("x".repeat(129))),
        ("fingerprint", json!("abcdef0")),
        ("fingerprint", json!("a".repeat(65))),
        ("fingerprint", json!("1234567A")),
        ("fingerprint", json!("1234567z")),
        ("path", json!("/")),
    ] {
        let mut item = note(0);
        item["anchor"][field] = value;
        bad.push(json!([item]));
    }
    for case in bad {
        assert!(f.save(&rev, case).is_err());
    }
    assert_eq!(f.load().unwrap().revision, rev);
}
