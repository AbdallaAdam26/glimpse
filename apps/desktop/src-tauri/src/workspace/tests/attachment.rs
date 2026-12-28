use super::*;

const OTHER: &str = "docs/other.md";

struct Case {
    _temp: TempDir,
    root: PathBuf,
    workspace: Workspace,
    id: String,
    path: String,
    session: Session,
}

impl Case {
    fn new() -> Self {
        let (_temp, root, workspace, id) = fixture();
        fs::create_dir(root.join("docs")).unwrap();
        fs::write(root.join(OTHER), "other").unwrap();
        let active = root.join("main.py");
        fs::write(&active, "before").unwrap();
        let mut session = Session::default();
        workspace.open(&id, "main.py", &mut session).unwrap();
        Self {
            _temp,
            root,
            workspace,
            id,
            session,
            path: active.to_str().unwrap().to_owned(),
        }
    }

    fn reference(&self, relative: &str) -> io::Result<Peek> {
        self.workspace
            .reference(&self.id, &self.path, relative, &self.session)
    }

    #[track_caller]
    fn reject_both(&self, relative: &str) {
        assert!(self.attachment(relative).is_err(), "attachment: {relative}");
        assert!(self.reference(relative).is_err(), "reference: {relative}");
    }

    fn attachment(&self, relative: &str) -> io::Result<Peek> {
        self.workspace
            .attachment(&self.id, &self.path, relative, &self.session)
    }
}

#[test]
fn read_only_attachment_and_reference_preserve_history_and_save_grant() {
    let mut c = Case::new();
    let target = c.root.join(OTHER);
    let text = "🦀\r\nsecond\rthird\n";
    fs::write(&target, text).unwrap();
    c.session.save(&c.path, "before", "saved".into()).unwrap();
    let history = c.session.list_history(&c.path).unwrap();
    c.session.set_source_read_only(true);
    for snapshot in [c.attachment(OTHER), c.reference(OTHER)] {
        assert_eq!(
            json!(snapshot.unwrap()),
            json!({"relativePath":OTHER,"text":text})
        );
    }
    c.reject_both("main.py");
    assert!(c.session.source_read_only());
    assert_eq!(c.session.list_history(&c.path).unwrap().len(), 1);
    assert_eq!(
        c.session.read_history(&c.path, &history[0].id).unwrap(),
        "before"
    );
    c.session.set_source_read_only(false);
    assert!(
        c.session
            .save(target.to_str().unwrap(), text, "edit".into())
            .is_err()
    );
    assert_eq!(fs::read_to_string(target).unwrap(), text);
    c.session.save(&c.path, "saved", "next".into()).unwrap();
}

#[test]
fn enforces_byte_limit_and_text_checks_without_truncation() {
    let c = Case::new();
    let target = c.root.join(OTHER);
    let text = "🦀".repeat(32768);
    fs::write(&target, &text).unwrap();
    assert_eq!(c.attachment(OTHER).unwrap().text, text);
    fs::write(&target, format!("{text}x")).unwrap();
    assert!(c.attachment(OTHER).is_err());
    assert!(c.workspace.peek(&c.id, OTHER).is_ok());
    for invalid in [b"a\0b".as_slice(), &[0xff]] {
        fs::write(&target, invalid).unwrap();
        c.reject_both(OTHER);
    }
}

#[test]
fn both_paths_must_still_be_allowed() {
    let c = Case::new();
    fs::write(c.root.join("docs/.gitignore"), "!other.md").unwrap();
    for rule in ["main.py", "docs/", OTHER, "!invalid"] {
        fs::write(c.root.join(".glimpseignore"), rule).unwrap();
        c.reject_both(OTHER);
    }
    fs::write(c.root.join(".glimpseignore"), "").unwrap();
    c.attachment(OTHER).unwrap();
    c.reference(OTHER).unwrap();
    fs::write(c.root.join("docs/.gitignore"), "*.md").unwrap();
    c.reject_both(OTHER);
}

#[test]
fn rejects_stale_session_root_and_outside_active_path() {
    let mut c = Case::new();
    c.workspace.open(&c.id, OTHER, &mut c.session).unwrap();
    fs::write(c.root.join("third"), "three").unwrap();
    c.reject_both("third");
    c.workspace.open(&c.id, "main.py", &mut c.session).unwrap();
    let next = c.workspace.select(Some(c.root.clone())).unwrap().unwrap();
    c.reject_both(OTHER);
    c.id = next.id;
    c.attachment(OTHER).unwrap();
    c.reference(OTHER).unwrap();
    let outside = c.root.parent().unwrap().join("outside");
    fs::write(&outside, "outside").unwrap();
    c.session.open(Some(outside.clone())).unwrap();
    c.path = outside.to_str().unwrap().to_owned();
    c.reject_both(OTHER);
}

#[test]
fn rejects_replaced_active_identity_and_unsafe_targets() {
    let c = Case::new();
    fs::write(c.root.join(".env"), "x").unwrap();
    for path in [
        "main.py",
        "MAIN.PY",
        "./main.py",
        "docs/../main.py",
        "docs",
        ".env",
        "../outside",
        &c.path,
    ] {
        c.reject_both(path);
    }
    fs::rename(&c.path, c.root.join("old.py")).unwrap();
    fs::write(&c.path, "before").unwrap();
    c.reject_both(OTHER);
}

#[cfg(unix)]
#[test]
fn rejects_linked_files_and_directories() {
    use std::os::unix::fs::symlink;
    let c = Case::new();
    symlink("main.py", c.root.join("alias")).unwrap();
    symlink("docs", c.root.join("linked")).unwrap();
    symlink(OTHER, c.root.join("other")).unwrap();
    for path in ["alias", "linked/other.md", "other"] {
        c.reject_both(path);
    }
    fs::hard_link(&c.path, c.root.join("hard")).unwrap();
    c.reject_both("hard");
    c.reject_both(OTHER);
}

mod reference;
mod revalidation;
