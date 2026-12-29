use super::*;
use crate::workspace::imports::ImportPeek;

mod two_hops;

const EXPORT: &str = "export { value } from '../lib/impl';\r\n";
const DIRECT: &str = "export function value() { return '🌱' }\r\n";

fn project() -> Project {
    let p = Project::new();
    fs::create_dir(p.root.join("lib")).unwrap();
    fs::write(p.root.join("src/helper.ts"), EXPORT).unwrap();
    fs::write(p.root.join("lib/impl.js"), DIRECT).unwrap();
    p
}

fn named(p: &Project, name: &str) -> io::Result<ImportPeek> {
    p.workspace
        .peek_import_target(&p.id, &p.source, "./helper", name, &p.session)
}

#[test]
fn follows_one_named_hop_only_when_requested_and_preserves_the_grant() {
    let mut p = project();
    assert_eq!(
        serde_json::to_value(ImportPeek::from(p.peek("./helper").unwrap())).unwrap(),
        json!({"relativePath": "src/helper.ts", "text": EXPORT})
    );
    assert_eq!(
        serde_json::to_value(named(&p, "value").unwrap()).unwrap(),
        json!({"relativePath": "lib/impl.js", "text": DIRECT})
    );
    assert!(named(&p, "").is_err());
    assert!(named(&p, "other").is_err());
    assert!(p.session.list_history(&p.source).unwrap().is_empty());
    let fresh = p.workspace.select(Some(p.root.clone())).unwrap().unwrap();
    assert!(named(&p, "value").is_err());
    p.id = fresh.id;
    assert!(named(&p, "value").is_err());
}

#[test]
fn named_lookup_never_falls_back_to_an_immediate_definition() {
    let p = project();
    fs::write(p.root.join("src/helper.ts"), DIRECT).unwrap();
    assert!(named(&p, "value").is_err());
    assert_eq!(p.peek("./helper").unwrap().text, DIRECT);
}

#[test]
fn rejects_unsafe_ambiguous_and_indirect_forms() {
    let p = project();
    let barrel = p.root.join("src/helper.ts");
    for text in [
        "export * from '../lib/impl'",
        "export { other as value } from '../lib/impl'",
        "export { value } from 'pkg'",
        "export { value } from '../../escape'",
        "export { value } from './helper'",
        "export { value } from './main'",
        "export { value } from '../lib/impl'; export * from '../lib/impl'",
        "const x = import('../lib/impl')",
        "// export { value } from '../lib/impl'",
        "export { value } from '../lib/impl' + suffix",
    ] {
        fs::write(&barrel, text).unwrap();
        assert!(named(&p, "value").is_err(), "{text}");
    }
    fs::write(&barrel, EXPORT).unwrap();
    for text in [
        "export { value } from '../src/helper'",
        "export { value } from './third'",
        "export * from './third'",
        "export const another = 1",
        "export function value() {} export * from './third'",
        "export const value = '\0'",
    ] {
        fs::write(p.root.join("lib/impl.js"), text).unwrap();
        assert!(named(&p, "value").is_err(), "{text}");
    }
}

#[test]
fn both_modules_obey_ignores_ambiguity_and_size_bounds() {
    for (path, competing) in [
        ("src/helper.ts", "src/helper.js"),
        ("lib/impl.js", "lib/impl.ts"),
    ] {
        let p = project();
        let rules = p.root.join(".glimpseignore");
        fs::write(&rules, path).unwrap();
        assert!(named(&p, "value").is_err());
        fs::write(rules, "").unwrap();
        fs::write(p.root.join(competing), DIRECT).unwrap();
        assert!(named(&p, "value").is_err());
        fs::rename(p.root.join(competing), p.root.join("other.ts")).unwrap();
        let file = p.root.join(path);
        let mut source = fs::read(&file).unwrap();
        source.resize(PEEK_LIMIT as usize, b' ');
        fs::write(&file, &source).unwrap();
        assert!(named(&p, "value").is_ok());
        source.push(b' ');
        fs::write(&file, source).unwrap();
        assert!(named(&p, "value").is_err());
    }
}

#[cfg(unix)]
#[test]
fn links_to_the_same_file_are_rejected_at_either_hop() {
    for path in ["src/helper.ts", "lib/impl.js"] {
        let p = project();
        let original = p.root.join("original.ts");
        let link = p.root.join(path);
        fs::rename(&link, &original).unwrap();
        std::os::unix::fs::symlink(original, link).unwrap();
        assert!(named(&p, "value").is_err());
    }
}
