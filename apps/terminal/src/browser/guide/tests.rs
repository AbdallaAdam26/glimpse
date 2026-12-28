use super::*;
use std::{fs, os::unix::fs::symlink};
use tempfile::tempdir;

#[test]
fn ranked_candidates_skip_unsafe_names_generated_files_and_fixtures() {
    let paths = [
        "README.rst",
        "readme.md",
        "examples/main.js",
        "tests/app.py",
        "src/index.ts",
        "src/main.rs",
        "auth.test.ts",
        "src/router.py",
        "generated/middleware.ts",
        "bad\x1b/middleware.js",
        "router.d.ts",
    ];
    let selected: Vec<_> = rank::select(paths.into_iter())
        .map(|pick| paths[pick.file])
        .collect();
    assert_eq!(selected, ["readme.md", "src/main.rs", "src/router.py"]);
    assert_eq!(
        rank::select(["tools/foo.spec.ts"].into_iter())
            .next()
            .unwrap()
            .reason,
        "Test filename"
    );
}

#[test]
fn introduction_only_uses_short_plain_prose() {
    let text = "\u{feff}---\r\nlayout: docs\r\n---\r\n# Title\n![logo](url)\n<!-- hidden -->\n## Overview\nAtlas checks sessions\nfor the café API.\n\nMore text below.";
    assert_eq!(
        intro::extract(text, &mut false).as_deref(),
        Some("Atlas checks sessions for the café API.")
    );
    assert!(intro::extract("これは説明です。", &mut false).is_some());
    for invalid in [
        "A hidden \x1b[31mcode",
        "A hidden \u{202e}control",
        "A quick guide\ncargo run",
        "<!--\nA hidden comment",
        "Try https://example.org now",
        "## Install\nRun this command",
        "    an indented command",
        &"word ".repeat(50),
    ] {
        assert!(intro::extract(invalid, &mut false).is_none(), "{invalid:?}");
    }
    for prefix in ["\n".repeat(64), "界".repeat(3000)] {
        let mut partial = false;
        assert!(intro::extract(&prefix, &mut partial).is_none());
        assert!(partial);
    }
}

#[test]
fn lazy_scan_respects_links_exclusions_and_readme_budget() {
    let tmp = tempdir().unwrap();
    let dir = tmp.path();
    fs::write(dir.join(".glimpseignore"), "README.md\nmain.js\n").unwrap();
    fs::write(dir.join("README.md"), "Excluded project description").unwrap();
    fs::write(dir.join("main.js"), "").unwrap();
    symlink("README.md", dir.join("README.txt")).unwrap();
    let mut browser = Browser::new(dir).unwrap();
    assert!(browser.guide.is_none());
    fs::write(dir.join("app.py"), [0xff]).unwrap();
    let readme = dir.join("README");
    let mut bytes = b"A small project.\n\n".to_vec();
    bytes.resize(65536, b' ');
    fs::write(&readme, bytes).unwrap();
    browser.handle(Key::Char('i'), 4);
    let guide = browser.guide.as_ref().unwrap();
    assert!(!guide.partial);
    assert_eq!(guide.description.as_deref(), Some("A small project."));
    assert_eq!(guide.steps.len(), 2);
    assert_eq!(guide.scan.path(guide.steps[1].file), "app.py");
    fs::write(readme, vec![b'x'; 65537]).unwrap();
    let guide = Guide::load(&browser.root).unwrap();
    assert!(guide.partial && guide.description.is_none());
    assert!(guide.frame(30, 3, None).contains("Partial"));
}

#[test]
fn open_rechecks_rules_and_identity_then_restores_selection() {
    let tmp = tempdir().unwrap();
    let dir = tmp.path();
    let file = dir.join("main.rs");
    fs::write(&file, "original").unwrap();
    let mut browser = Browser::new(dir).unwrap();
    let before = browser.frame(80, 5);
    browser.handle(Key::Char('i'), 4);
    fs::write(dir.join(".glimpseignore"), "main.rs").unwrap();
    assert!(matches!(browser.handle(Key::Enter, 4), Action::Stay));
    assert!(browser.frame(80, 5).contains("Cannot open"));
    fs::write(dir.join(".glimpseignore"), "").unwrap();
    fs::rename(&file, dir.join("old")).unwrap();
    fs::write(&file, "replacement").unwrap();
    assert!(matches!(browser.handle(Key::Enter, 4), Action::Stay));
    browser.handle(Key::Escape, 4);
    assert_eq!(browser.frame(80, 5), before);
    browser.handle(Key::Char('i'), 4);
    fs::write(file, "fresh").unwrap();
    assert!(matches!(browser.handle(Key::Enter,4),Action::View(_,text) if text=="fresh"));
    assert_eq!(browser.frame(80, 5), before);
}

#[test]
fn empty_guide_never_opens_a_folder_entry() {
    let tmp = tempdir().unwrap();
    fs::write(tmp.path().join("unknown.txt"), "data").unwrap();
    let mut browser = Browser::new(tmp.path()).unwrap();
    browser.handle(Key::Char('i'), 4);
    assert!(browser.frame(40, 4).contains("No suggested files"));
    assert!(matches!(browser.handle(Key::Enter, 4), Action::Stay));
    assert!(browser.guide.is_some());
    assert!(matches!(browser.handle(Key::Char('Q'), 4), Action::Quit));
}
