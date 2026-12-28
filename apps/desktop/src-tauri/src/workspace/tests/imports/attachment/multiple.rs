use super::*;

const MANUAL: &str = "notes.md";
const HELPER: &str = "src/helper.ts";
const GUIDE: &str = "guide.md";
const EXTRA: &str = "src/extra.ts";

fn project() -> Project {
    let mut p = Project::new();
    fs::write(
        &p.source,
        "import { value } from './helper'\nimport { extra } from './extra'\n",
    )
    .unwrap();
    p.workspace
        .open(&p.id, "src/main.ts", &mut p.session)
        .unwrap();
    for (path, text) in [
        (MANUAL, "notes\r\n"),
        (HELPER, "export const value = 1\n"),
        (GUIDE, "guide"),
        (EXTRA, "export const extra = '例'\n"),
    ] {
        fs::write(p.root.join(path), text).unwrap();
    }
    p
}

impl Project {
    fn manual(&self, relative: &str) -> io::Result<Peek> {
        self.workspace
            .attachment(&self.id, &self.source, relative, &self.session)
    }
}

fn snapshots(p: &Project) -> [Peek; 4] {
    let files = [
        p.manual(MANUAL).unwrap(),
        p.attach("./helper").unwrap(),
        p.manual(GUIDE).unwrap(),
        p.attach("./extra").unwrap(),
    ];
    for (file, expected) in files.iter().zip([MANUAL, HELPER, GUIDE, EXTRA]) {
        assert_eq!(file.relative_path, expected);
        assert_eq!(
            file.text,
            fs::read_to_string(p.root.join(expected)).unwrap()
        );
    }
    files
}

#[test]
fn rechecks_each_path_and_complete_text_in_a_mixed_selection() {
    let p = project();
    let [notes, helper, guide, extra] = snapshots(&p);
    fs::write(p.root.join(MANUAL), "notes\n").unwrap();
    fs::rename(p.root.join(HELPER), p.root.join("src/helper.js")).unwrap();
    fs::rename(p.root.join(GUIDE), p.root.join("moved.md")).unwrap();
    fs::write(
        p.root.join(EXTRA),
        format!("{}export const another = 2\n", extra.text),
    )
    .unwrap();

    assert_eq!(p.manual(MANUAL).unwrap().text, "notes\n");
    assert_eq!(notes.text, "notes\r\n");
    let resolved = p.attach("./helper").unwrap();
    assert_eq!(resolved.relative_path, "src/helper.js");
    assert_eq!(resolved.text, helper.text);
    assert!(p.manual(&guide.relative_path).is_err());
    assert_ne!(p.attach("./extra").unwrap().text, extra.text);
}

#[test]
fn previous_reads_never_bypass_exclusions_resolution_or_save_scope() {
    let mut p = project();
    let files = snapshots(&p);
    fs::write(p._temp.path().join("outside.ts"), "outside").unwrap();
    let attached = p.root.join(EXTRA);
    let inactive = attached.to_str().unwrap();
    assert!(
        p.workspace
            .attachment(&p.id, inactive, GUIDE, &p.session)
            .is_err()
    );
    assert!(
        p.workspace
            .import_attachment(&p.id, inactive, "./helper", &p.session)
            .is_err()
    );
    fs::write(p.root.join(".glimpseignore"), "notes.md\nsrc/extra.ts\n").unwrap();
    fs::write(p.root.join("src/helper.js"), "competitor").unwrap();
    assert!(p.manual(MANUAL).is_err());
    assert!(p.attach("./helper").is_err());
    assert_eq!(p.manual(GUIDE).unwrap().text, "guide");
    assert!(p.attach("./extra").is_err());
    assert!(p.manual(EXTRA).is_err());
    assert!(p.manual("../outside.ts").is_err());
    assert!(p.attach("../../outside").is_err());
    assert!(p.attach("./main").is_err());

    for file in files {
        let path = p.root.join(&file.relative_path);
        assert!(
            p.session
                .save(path.to_str().unwrap(), &file.text, "edit".into())
                .is_err()
        );
        assert_eq!(fs::read_to_string(path).unwrap(), file.text);
    }
    assert!(p.session.list_history(&p.source).unwrap().is_empty());
}

#[test]
fn stale_requests_fail_across_active_document_and_workspace_switches() {
    let mut p = project();
    snapshots(&p);
    p.workspace.open(&p.id, EXTRA, &mut p.session).unwrap();
    assert!(p.manual(MANUAL).is_err());
    assert!(p.attach("./helper").is_err());
    p.workspace
        .open(&p.id, "src/main.ts", &mut p.session)
        .unwrap();
    snapshots(&p);

    let other = project();
    fs::write(other.root.join(MANUAL), "second workspace").unwrap();
    fs::write(other.root.join(HELPER), "second helper").unwrap();
    let next = p
        .workspace
        .select(Some(other.root.clone()))
        .unwrap()
        .unwrap();
    assert!(p.manual(MANUAL).is_err());
    assert!(p.attach("./helper").is_err());
    let old_id = std::mem::replace(&mut p.id, next.id);
    assert!(p.manual(MANUAL).is_err());
    assert!(p.attach("./helper").is_err());

    p.workspace
        .open(&p.id, "src/main.ts", &mut p.session)
        .unwrap();
    p.source = other.source;
    p.root = other.root;
    let [notes, helper, ..] = snapshots(&p);
    assert_eq!(notes.text, "second workspace");
    assert_eq!(helper.text, "second helper");
    p.id = old_id;
    assert!(p.manual(MANUAL).is_err());
    assert!(p.attach("./helper").is_err());
}
