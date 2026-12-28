use super::*;
use std::{
    fs,
    os::unix::{fs::symlink, net::UnixListener},
};
use tempfile::tempdir;

mod filter;
mod find;
mod glimpseignore;
mod help;
mod palette;
mod pins;
mod quick;
mod reload;
mod symbols;

fn names(browser: &Browser) -> Vec<&str> {
    browser
        .page
        .listing
        .entries
        .iter()
        .map(|e| e.name.as_str())
        .collect()
}

#[test]
fn local_ignore_layers_exclude_generated_and_recheck_before_read() {
    let temp = tempdir().unwrap();
    let root = temp.path();
    for name in [
        "node_modules",
        "target",
        "DIST",
        ".git",
        "build",
        "src",
        "ignored",
    ] {
        fs::create_dir(root.join(name)).unwrap();
    }
    fs::write(root.join(".gitignore"), "/ignored/\n*.log\n/src/blocked\n").unwrap();
    fs::write(root.join("src/.gitignore"), "!keep.log\n/local\n").unwrap();
    fs::write(root.join("src/.ignore"), "skip\n").unwrap();
    for name in ["keep.log", "other.log", "blocked", "local", "skip", ".env"] {
        fs::write(root.join("src").join(name), "text").unwrap();
    }
    let mut browser = Browser::new(root).unwrap();
    assert_eq!(names(&browser), ["src"]);
    browser.enter().unwrap();
    assert_eq!(names(&browser), ["keep.log"]);
    assert!(matches!(browser.enter(), Ok(Action::View(_, _))));
    fs::write(root.join(".gitignore"), "src/\n").unwrap();
    assert!(browser.enter().is_err());
    browser.handle(Key::Left, 5);
    browser.handle(Key::Char('r'), 5);
    assert_eq!(names(&browser), ["ignored"]);
}

#[test]
fn refuses_links_special_files_and_swapped_entries() {
    let temp = tempdir().unwrap();
    let root = temp.path();
    let outside = tempdir().unwrap();
    fs::write(outside.path().join("outside"), "outside").unwrap();
    symlink(outside.path(), root.join("alias")).unwrap();
    assert!(Browser::new(&root.join("alias")).is_err());
    fs::hard_link(outside.path().join("outside"), root.join("hard")).unwrap();
    let _socket = UnixListener::bind(root.join("sock")).unwrap();
    fs::write(root.join("file"), "ok").unwrap();
    let mut browser = Browser::new(root).unwrap();
    assert_eq!(names(&browser), ["file"]);
    fs::rename(root.join("file"), root.join("old")).unwrap();
    symlink(outside.path().join("outside"), root.join("file")).unwrap();
    assert!(browser.enter().is_err());
    symlink(outside.path().join("outside"), root.join(".gitignore")).unwrap();
    assert!(Browser::new(root).is_err());
}

#[test]
fn changing_ancestor_or_root_invalidates_access() {
    let temp = tempdir().unwrap();
    let root = temp.path().join("root");
    fs::create_dir_all(root.join("src")).unwrap();
    fs::write(root.join("src/file"), "ok").unwrap();
    let mut browser = Browser::new(&root).unwrap();
    browser.enter().unwrap();
    fs::rename(root.join("src"), root.join("old")).unwrap();
    symlink(root.join("old"), root.join("src")).unwrap();
    assert!(browser.enter().is_err());
    browser.handle(Key::Left, 2);
    browser.handle(Key::Left, 2);
    assert!(browser.trail.is_empty());
    fs::rename(&root, temp.path().join("old")).unwrap();
    fs::create_dir(&root).unwrap();
    assert!(browser.root.list(&[]).is_err());
}

#[test]
fn malformed_sources_and_excessive_rules_fail_safely() {
    let temp = tempdir().unwrap();
    let root = temp.path();
    fs::write(root.join("bad"), b"x\0y").unwrap();
    let mut browser = Browser::new(root).unwrap();
    assert!(matches!(browser.handle(Key::Enter, 1), Action::Stay));
    assert!(browser.frame(80, 4).contains("Cannot open"));
    fs::write(root.join(".ignore"), "a\n".repeat(1025)).unwrap();
    assert!(Browser::new(root).is_err());
}

#[test]
fn caps_listings_and_escapes_display_names() {
    let temp = tempdir().unwrap();
    fs::write(temp.path().join("a\x1b]52;bad\x07\u{202e}"), "ok").unwrap();
    let mut browser = Browser::new(temp.path()).unwrap();
    let frame = browser.frame(80, 4);
    assert!(frame.contains("a\\x1b]52;bad\\x07\\u{202e}"));
    assert!(!frame.contains("\x1b]52"));
    for i in 0..1024 {
        fs::write(temp.path().join(format!("f{i}")), "").unwrap();
    }
    browser.handle(Key::Char('r'), 2);
    assert_eq!(names(&browser).len(), 1024);
    assert!(browser.frame(80, 4).contains("truncated"));
}
