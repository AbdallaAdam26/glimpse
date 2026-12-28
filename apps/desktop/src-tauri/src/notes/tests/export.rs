use super::*;
use std::sync::Mutex;

impl Fixture {
    fn persist_notes(&self, notes: Value) -> String {
        self.save(&self.load().unwrap().revision, notes)
            .unwrap()
            .revision
    }

    pub(super) fn export(
        &mut self,
        revision: &str,
        dialog: impl FnOnce(&Mutex<Session>) -> Option<PathBuf>,
    ) -> io::Result<bool> {
        let session = Mutex::new(std::mem::take(&mut self.session));
        let result = crate::notes::export::run(
            &session,
            &WorkspaceState::default(),
            &self.data,
            &self.path,
            revision,
            || dialog(&session),
        );
        self.session = session.into_inner().unwrap();
        result
    }
}

#[test]
fn exports_only_persisted_literals_with_safe_fences_and_original_lines() {
    let mut f = Fixture::new();
    let mut first = note(0);
    first["anchor"]["line"] = json!(37);
    first["anchor"]["symbol"] = json!("greet\n~~~\n# title");
    first["anchor"]["excerpt"] = json!("<script>example()</script> ```");
    first["body"] = json!("🌍\n`````\n![image](https://example.invalid/x)\n<div>literal</div>");
    let revision = f.persist_notes(json!([first, note(1), note(2)]));
    let before = fs::read(f.record()).unwrap();
    let output = f._root.path().join("review.md");
    assert!(f.export(&revision, |_| Some(output.clone())).unwrap());
    let markdown = fs::read_to_string(&output).unwrap();
    assert!(markdown.starts_with("# Notes\n\n## Note · Original line 37\n"));
    assert!(markdown.contains("## Question · Original line 1"));
    assert!(markdown.contains("## Bookmark · Original line 1"));
    assert!(markdown.contains("**Symbol**\n\n```\ngreet\n~~~\n# title\n```\n"));
    assert!(markdown.contains("**Excerpt**\n\n````\n<script>example()</script> ```\n````\n"));
    assert!(markdown.contains("**Body**\n\n``````\n🌍\n`````\n![image](https://example.invalid/x)\n<div>literal</div>\n``````\n"));
    for hidden in [
        &f.path[..],
        "fixture.ts",
        "source omitted",
        &revision,
        "09abcdef",
        "12345678-1234",
    ] {
        assert!(!markdown.contains(hidden));
    }
    assert_eq!(fs::read(f.record()).unwrap(), before);
    assert_eq!(fs::read_to_string(&f.path).unwrap(), "source omitted");
    assert!(f.session.list_history(&f.path).unwrap().is_empty());
    assert!(f.session.verify_active(&f.path).is_ok());
}

#[test]
fn empty_stale_inactive_and_corrupt_requests_never_reach_dialog() {
    let mut f = Fixture::new();
    let empty = f.load().unwrap().revision;
    assert!(f.export(&empty, |_| panic!()).is_err());
    assert!(!f.data.exists());
    let revision = f.persist_notes(json!([note(1)]));
    assert!(f.export(&empty, |_| panic!()).is_err());
    fs::write(f.record(), b"{").unwrap();
    assert!(f.export(&revision, |_| panic!()).is_err());
    assert_eq!(fs::read(f.record()).unwrap(), b"{");
    let mut f = Fixture::new();
    let revision = f.persist_notes(json!([note(1)]));
    f.session = Session::default();
    assert!(f.export(&revision, |_| panic!()).is_err());
}

#[test]
fn cancel_releases_session_and_creates_no_export() {
    let mut f = Fixture::new();
    let revision = f.persist_notes(json!([note(2)]));
    assert!(
        !f.export(&revision, |session| {
            assert!(session.try_lock().is_ok());
            None
        })
        .unwrap()
    );
    assert_eq!(fs::read_dir(f._root.path()).unwrap().count(), 2);
    assert_eq!(f.load().unwrap().revision, revision);
}

#[test]
fn changed_notes_during_save_dialog_do_not_export_old_data() {
    let mut f = Fixture::new();
    let revision = f.persist_notes(json!([note(0)]));
    let output = f._root.path().join("review.md");
    let data = f.data.clone();
    let path = f.path.clone();
    assert!(
        f.export(&revision, |session| {
            let session = session.try_lock().unwrap();
            access(
                &session,
                &path,
                &data,
                None,
                Some(Update {
                    revision: revision.clone(),
                    notes: json!([note(2)]),
                }),
            )
            .unwrap();
            Some(output.clone())
        })
        .is_err()
    );
    assert!(!output.exists());
    assert_eq!(to_value(f.load().unwrap().notes).unwrap(), json!([note(2)]));
}

#[test]
fn switching_or_replacing_the_active_document_cancels_publication() {
    for same_path in [false, true] {
        let mut f = Fixture::new();
        let revision = f.persist_notes(json!([note(1)]));
        let output = f._root.path().join("export.md");
        let other = f._root.path().join("other.ts");
        let path = PathBuf::from(&f.path);
        fs::write(&other, "other").unwrap();
        assert!(
            f.export(&revision, |session| {
                let next = if same_path {
                    fs::rename(&path, path.with_extension("previous")).unwrap();
                    fs::write(&path, "new").unwrap();
                    path
                } else {
                    other
                };
                session.try_lock().unwrap().open(Some(next)).unwrap();
                Some(output.clone())
            })
            .is_err()
        );
        assert!(!output.exists());
    }
}

#[test]
fn existing_markdown_source_and_other_destinations_are_preserved() {
    let mut f = Fixture::new();
    let source = f._root.path().join("source.md");
    fs::write(&source, "original").unwrap();
    f.session.open(Some(source.clone())).unwrap();
    f.path = source.canonicalize().unwrap().to_str().unwrap().into();
    let revision = f.persist_notes(json!([note(0)]));
    let existing = f._root.path().join("existing.md");
    fs::write(&existing, "existing").unwrap();
    for path in [
        source.clone(),
        existing.clone(),
        source.with_extension("txt"),
        source.with_extension("md.txt"),
        f._root.path().join("absent/out.md"),
        PathBuf::from("relative.md"),
    ] {
        assert!(f.export(&revision, |_| Some(path)).is_err());
    }
    assert_eq!(fs::read_to_string(source).unwrap(), "original");
    assert_eq!(fs::read_to_string(existing).unwrap(), "existing");
    assert_eq!(fs::read_dir(f._root.path()).unwrap().count(), 4);
}
