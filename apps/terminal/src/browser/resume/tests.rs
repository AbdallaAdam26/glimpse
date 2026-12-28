use super::*;
use crate::browser::{Action, Root, quick::Quick};
use std::fs;

fn open(root: &Root, file: usize) -> (Source, String) {
    let Action::View(source, text) = Quick::scan(root).unwrap().open(root, file).unwrap() else {
        panic!()
    };
    (source, text)
}

fn visit(cache: &mut Resume, root: &Root, file: usize) -> Destination {
    let (mut source, text) = open(root, file);
    let destination = cache.destination(&mut source, &text);
    cache.remember(
        source,
        &text,
        Place {
            row: 1,
            level: Some(2),
        },
    );
    destination
}

#[test]
fn resume_evicts_least_recent_file_and_forgets_on_exit() {
    let dir = tempfile::tempdir().unwrap();
    for i in 0..=LIMIT {
        fs::write(dir.path().join(format!("{i:02}")), "a\nb").unwrap();
    }
    let root = Root::new(dir.path()).unwrap();
    let mut cache = Resume::default();
    for i in 0..LIMIT {
        assert!(matches!(visit(&mut cache, &root, i), Destination::Start));
    }
    assert!(matches!(
        visit(&mut cache, &root, 0),
        Destination::Resume(_)
    ));
    assert!(matches!(
        visit(&mut cache, &root, LIMIT),
        Destination::Start
    ));
    assert_eq!(cache.recent.len(), LIMIT);
    assert!(matches!(
        visit(&mut cache, &root, 0),
        Destination::Resume(_)
    ));
    assert!(matches!(visit(&mut cache, &root, 1), Destination::Start));
    assert_eq!(cache.recent.len(), LIMIT);
    assert!(matches!(
        visit(&mut Resume::default(), &root, 0),
        Destination::Start
    ));
}

#[test]
fn resume_checks_route_and_bytes_even_with_identical_names_and_lengths() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    for folder in ["a", "b"] {
        fs::create_dir(path.join(folder)).unwrap();
        fs::write(path.join(folder).join("demo"), "a\nb").unwrap();
    }
    let root = Root::new(path).unwrap();
    let mut cache = Resume::default();
    for i in 0..2 {
        assert!(matches!(visit(&mut cache, &root, i), Destination::Start));
    }
    fs::write(path.join("a/demo"), "a\nc").unwrap();
    assert!(matches!(visit(&mut cache, &root, 0), Destination::Start));
    assert!(matches!(
        visit(&mut cache, &root, 1),
        Destination::Resume(_)
    ));
    fs::rename(path.join("b/demo"), path.join(".old")).unwrap();
    fs::write(path.join("b/demo"), "a\nb").unwrap();
    assert!(matches!(visit(&mut cache, &root, 1), Destination::Start));
    fs::rename(path.join("a"), path.join(".prior")).unwrap();
    fs::create_dir(path.join("a")).unwrap();
    fs::rename(path.join(".prior/demo"), path.join("a/demo")).unwrap();
    assert!(matches!(visit(&mut cache, &root, 0), Destination::Start));
    assert_eq!(cache.recent.len(), 2);
}
