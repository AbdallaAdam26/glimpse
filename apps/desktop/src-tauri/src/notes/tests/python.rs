use super::*;
use same_file::Handle;

const SOURCE: &str = "total = 7\nclass Café:\n    def 計算(self):\n        return total\n";
const LEGACY: &str = "1034f40c07d696350d811c9dc500001505";
const SYMBOL: &str = "15d7b479950dbc8c0d4274c577ddb37b39";

fn anchors() -> Value {
    let mut legacy = note(0);
    legacy["body"] = json!("Earlier note");
    legacy["anchor"] = json!({
        "line":1, "excerpt":"total = 7", "symbol":"", "fingerprint":LEGACY
    });
    let mut method = note(1);
    method["body"] = json!("Pourquoi `total` ? 🦀");
    method["anchor"] = json!({
        "line":4, "excerpt":"return total", "symbol":"Café.計算", "fingerprint":SYMBOL
    });
    json!([legacy, method])
}

#[test]
fn mixed_python_anchors_survive_source_replacement_reopen_and_read_only_export() {
    let mut f = Fixture::with_source("例.py", SOURCE);
    let initial = Handle::from_path(&f.path).unwrap();
    let notes = anchors();
    let legacy = f
        .save(&f.load().unwrap().revision, json!([notes[0]]))
        .unwrap();
    let saved = f.save(&legacy.revision, notes.clone()).unwrap();
    assert_eq!(json!(saved.notes), notes);
    assert_eq!(fs::read_to_string(&f.path).unwrap(), SOURCE);
    assert_eq!(f.session.active_identity(&f.path).unwrap(), &initial);
    let record = fs::read(f.record()).unwrap();

    let edited = format!("# moved down\n{SOURCE}");
    f.session.save(&f.path, SOURCE, edited.clone()).unwrap();
    let replaced = Handle::from_path(&f.path).unwrap();
    assert_ne!(initial, replaced);
    assert_eq!(f.session.active_identity(&f.path).unwrap(), &replaced);
    assert_eq!(json!(f.load().unwrap()), json!(saved));

    f.session = Session::default();
    f.session.set_source_read_only(true);
    f.session.open(Some(f.path.clone().into())).unwrap();
    let reopened = f.load().unwrap();
    assert_eq!(json!(reopened), json!(saved));
    assert!(f.export(&legacy.revision, |_| panic!()).is_err());
    let output = f._root.path().join("notes.md");
    assert!(
        f.export(&reopened.revision, |_| Some(output.clone()))
            .unwrap()
    );
    let md = fs::read_to_string(output).unwrap();
    assert!(md.contains("## Note · Original line 1\n\n**Symbol**\n\n```\n\n```"));
    assert!(md.contains("**Excerpt**\n\n```\ntotal = 7\n```"));
    assert!(md.contains("**Body**\n\n```\nEarlier note\n```"));
    assert!(md.contains("## Question · Original line 4\n\n**Symbol**\n\n```\nCafé.計算\n```"));
    assert!(md.contains("**Excerpt**\n\n```\nreturn total\n```"));
    assert!(md.contains("**Body**\n\n```\nPourquoi `total` ? 🦀\n```"));
    for hidden in [
        LEGACY,
        SYMBOL,
        &saved.revision,
        &f.path,
        "# moved down",
        "def 計算",
    ] {
        assert!(!md.contains(hidden));
    }
    assert_eq!(fs::read(f.record()).unwrap(), record);
    assert_eq!(fs::read_to_string(&f.path).unwrap(), edited);
    assert_eq!(Handle::from_path(&f.path).unwrap(), replaced);
    assert!(f.session.source_read_only());
    assert!(f.session.list_history(&f.path).unwrap().is_empty());
}

#[test]
fn source_save_during_python_export_requires_a_fresh_request() {
    let mut f = Fixture::with_source("example.py", SOURCE);
    let saved = f.save(&f.load().unwrap().revision, anchors()).unwrap();
    let output = f._root.path().join("notes.md");
    let path = f.path.clone();
    let edited = format!("\n{SOURCE}");
    let result = f.export(&saved.revision, |session| {
        session
            .try_lock()
            .unwrap()
            .save(&path, SOURCE, edited.clone())
            .unwrap();
        Some(output.clone())
    });
    assert!(result.is_err());
    assert!(!output.exists());
    assert_eq!(json!(f.load().unwrap()), json!(saved));
    assert!(f.export(&saved.revision, |_| Some(output)).unwrap());
    assert_eq!(fs::read_to_string(path).unwrap(), edited);
}
