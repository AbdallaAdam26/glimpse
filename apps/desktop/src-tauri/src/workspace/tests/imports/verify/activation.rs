use super::*;

const SPEC: &str = "./helper";
const SITE: &str = "import { value } from './helper'\r\nvalue()\r\n";

fn discovered() -> Project {
    let p = Project::target("src/helper.ts");
    fs::write(p.root.join(CALLER), SITE).unwrap();
    assert_eq!(p.workspace.peek(&p.id, CALLER).unwrap().text, SITE);
    assert!(p.verifies(CALLER, SPEC));
    p
}

fn activate(p: &mut Project, reviewed: &str) -> io::Result<Document> {
    p.session
        .open_caller(&p.workspace, &p.id, &p.source, CALLER, SPEC, reviewed)
}

fn reference(p: &Project) -> io::Result<Peek> {
    p.workspace.reference(&p.id, &p.source, CALLER, &p.session)
}

#[test]
fn activation_reads_the_replacement_caller_and_checks_its_new_specifier() {
    let mut p = discovered();
    let caller = p.root.join(CALLER);
    fs::rename(&caller, p.root.join("previous.ts")).unwrap();
    fs::write(p.root.join("src/others.ts"), "export function value() {}").unwrap();
    let changed = SITE.replace(SPEC, "./others");
    fs::write(caller, &changed).unwrap();

    let fresh = reference(&p).unwrap();
    assert_eq!(fresh.relative_path, CALLER);
    assert_eq!(fresh.text, changed);
    assert!(activate(&mut p, SITE).is_err());
    assert!(!p.verifies(CALLER, "./others"));
    assert!(p.verifies(CALLER, SPEC));
}

#[test]
fn target_moved_after_reference_read_cannot_verify_under_its_old_path() {
    let mut p = discovered();
    assert_eq!(reference(&p).unwrap().text, SITE);
    fs::rename(&p.source, p.root.join("src/helper.js")).unwrap();
    assert!(!p.verifies(CALLER, SPEC));
    assert!(reference(&p).is_err());
    assert!(activate(&mut p, SITE).is_err());
}

#[test]
fn grant_change_between_reference_and_verification_invalidates_the_request() {
    let mut p = discovered();
    assert_eq!(reference(&p).unwrap().text, SITE);
    let fresh = p.workspace.select(Some(p.root.clone())).unwrap().unwrap();
    assert!(!p.verifies(CALLER, SPEC));
    assert!(reference(&p).is_err());
    assert!(activate(&mut p, SITE).is_err());
    p.id = fresh.id;
    assert_eq!(reference(&p).unwrap().text, SITE);
    assert!(p.verifies(CALLER, SPEC));
}

#[test]
fn rejected_caller_preserves_history_active_grant_and_save_baseline() {
    let mut p = discovered();
    let original = "export function value() {}";
    let saved = format!("{original}\n");
    p.session.save(&p.source, original, saved.clone()).unwrap();
    let history = p.session.list_history(&p.source).unwrap();
    let reviewed = reference(&p).unwrap().text;
    let file = p.root.join(CALLER);
    for changed in [
        reviewed.replace("\r\n", "\n"),
        reviewed.replace("value()", "other()"),
        format!("{reviewed}extra"),
        "x".repeat(PEEK_LIMIT as usize + 1),
    ] {
        fs::write(&file, changed).unwrap();
        assert!(activate(&mut p, &reviewed).is_err());
    }
    fs::write(&file, &reviewed).unwrap();
    assert!(activate(&mut p, &"🦀".repeat(131073)).is_err());
    assert!(activate(&mut p, "bad\0").is_err());
    fs::write(p.root.join("src/helper.js"), original).unwrap();
    assert!(activate(&mut p, &reviewed).is_err());
    assert_eq!(
        json!(p.session.list_history(&p.source).unwrap()),
        json!(history)
    );
    assert!(
        p.session
            .save(file.to_str().unwrap(), &reviewed, "wrong".into())
            .is_err()
    );
    p.session.save(&p.source, &saved, original.into()).unwrap();
    assert_eq!(fs::read_to_string(file).unwrap(), reviewed);
}

#[test]
fn success_activates_exact_reviewed_text_with_normal_workspace_scope() {
    let mut p = discovered();
    let file = p.root.join(CALLER);
    let path = file.to_str().unwrap();
    let mut text = format!("\u{feff}{SITE}例");
    text.push_str(&" ".repeat(PEEK_LIMIT as usize - text.len()));
    fs::write(&file, &text).unwrap();
    let reviewed = reference(&p).unwrap().text;
    p.session.set_source_read_only(true);
    let opened = activate(&mut p, &reviewed).unwrap();
    assert_eq!(json!(opened), json!({"path":path, "text":text}));
    assert!(p.session.source_read_only());
    assert!(p.session.list_history(&p.source).is_err());
    assert!(p.session.list_history(path).unwrap().is_empty());
    p.session
        .reload(&p.workspace, path, &text, &text, Some(&p.id), Some(CALLER))
        .unwrap();
    p.session.set_source_read_only(false);
    p.session.save(path, &text, SITE.into()).unwrap();
    assert_eq!(fs::read_to_string(file).unwrap(), SITE);
}

#[test]
fn fresh_caller_text_does_not_override_changed_scope_or_resolution() {
    for (target, caller, spec, body, alternate) in [
        (
            "src/helper.py",
            "src/main.py",
            ".helper",
            "from .helper import value\nvalue()",
            "src/helper/__init__.py",
        ),
        (
            "src/helper.rs",
            "src/main.rs",
            "self::helper",
            "mod helper; use self::helper::value; fn main(){ value(); }",
            "src/helper/mod.rs",
        ),
    ] {
        let mut p = Project::target_with_text(target, "target");
        fs::write(p.root.join(caller), body).unwrap();
        let reviewed = p
            .workspace
            .reference(&p.id, &p.source, caller, &p.session)
            .unwrap();
        let open = |p: &mut Project| {
            p.session
                .open_caller(&p.workspace, &p.id, &p.source, caller, spec, &reviewed.text)
        };
        let rules = p.root.join(".glimpseignore");
        fs::write(&rules, caller).unwrap();
        assert!(open(&mut p).is_err());
        fs::write(rules, "").unwrap();
        fs::create_dir(p.root.join("src/helper")).unwrap();
        fs::write(p.root.join(alternate), "alternate").unwrap();
        assert!(open(&mut p).is_err());
        fs::rename(p.root.join("src/helper"), p.root.join("previous")).unwrap();
        assert_eq!(json!(open(&mut p).unwrap())["text"], body);
    }
}
