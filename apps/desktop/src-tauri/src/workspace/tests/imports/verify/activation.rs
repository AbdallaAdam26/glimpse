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

fn reference(p: &Project) -> io::Result<Peek> {
    p.workspace.reference(&p.id, &p.source, CALLER, &p.session)
}

#[test]
fn activation_reads_the_replacement_caller_and_checks_its_new_specifier() {
    let p = discovered();
    let caller = p.root.join(CALLER);
    fs::rename(&caller, p.root.join("previous.ts")).unwrap();
    fs::write(p.root.join("src/others.ts"), "export function value() {}").unwrap();
    let changed = SITE.replace(SPEC, "./others");
    fs::write(caller, &changed).unwrap();

    let fresh = reference(&p).unwrap();
    assert_eq!(fresh.relative_path, CALLER);
    assert_eq!(fresh.text, changed);
    assert!(!p.verifies(CALLER, "./others"));
    assert!(p.verifies(CALLER, SPEC));
}

#[test]
fn target_moved_after_reference_read_cannot_verify_under_its_old_path() {
    let p = discovered();
    assert_eq!(reference(&p).unwrap().text, SITE);
    fs::rename(&p.source, p.root.join("src/helper.js")).unwrap();
    assert!(!p.verifies(CALLER, SPEC));
    assert!(reference(&p).is_err());
}

#[test]
fn grant_change_between_reference_and_verification_invalidates_the_request() {
    let mut p = discovered();
    assert_eq!(reference(&p).unwrap().text, SITE);
    let fresh = p.workspace.select(Some(p.root.clone())).unwrap().unwrap();
    assert!(!p.verifies(CALLER, SPEC));
    assert!(reference(&p).is_err());
    p.id = fresh.id;
    assert_eq!(reference(&p).unwrap().text, SITE);
    assert!(p.verifies(CALLER, SPEC));
}
