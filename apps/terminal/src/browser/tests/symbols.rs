use super::*;

fn search(browser: &mut Browser, term: &str) {
    browser.handle(Key::FindSymbols, 4);
    for c in term.chars() {
        browser.handle(Key::Char(c), 4);
    }
    assert!(browser.frame(80, 6).contains("Enter search"));
    browser.handle(Key::Enter, 4);
}

#[test]
fn symbols_use_declaration_names_and_exact_identifier_coordinates() {
    let temp = tempdir().unwrap();
    let root = temp.path();
    for (path, text) in [
        ("a.js", "const caféJs = () => 1;"),
        ("b.TSX", "export function caféTs() { return <div/> }"),
        ("c.py", "@trace('café')\r\nasync def caféPy(): pass\r\n"),
        ("d.rs", "impl 中 { fn caféRs() {} }"),
        ("other.ts", "function other(){ const café = 2 }"),
        ("literal.py", "print('café')"),
        ("wrong.js", "function Café(){}"),
        ("other.txt", "fn café(){}"),
        ("ignored.rs", "fn café(){}"),
        (".gitignore", "ignored.rs"),
    ] {
        fs::write(root.join(path), text).unwrap();
    }
    symlink(root.join("a.js"), root.join("alias.js")).unwrap();
    let mut browser = Browser::new(root).unwrap();
    browser.handle(Key::End, 4);
    let prior = browser.frame(80, 6);
    search(&mut browser, "café");
    let frame = browser.frame(80, 6);
    assert!(
        !frame.contains("Partial") && frame.contains("1/4"),
        "{frame}"
    );
    for label in [
        "a.js:1  caféJs",
        "b.TSX:1  caféTs",
        "c.py:2  caféPy",
        "d.rs:1  caféRs",
    ] {
        assert!(frame.contains(label), "{frame}");
    }
    browser.handle(Key::Escape, 4);
    assert_eq!(browser.frame(80, 6), prior);
    for (steps, row, column, name) in [
        (2, 1, 10, "caféPy"),
        (3, 0, "impl 中 { fn ".len(), "caféRs"),
    ] {
        search(&mut browser, "café");
        for _ in 0..steps {
            browser.handle(Key::Down, 4);
        }
        let Action::View(source, _) = browser.handle(Key::Enter, 4) else {
            panic!()
        };
        assert_eq!(source.hit, Some((row, column, name.into())));
        assert_eq!(browser.frame(80, 6), prior);
    }
}

#[test]
fn symbols_recheck_bytes_identity_links_and_exclusions() {
    for change in ["moved", "same offset", "replaced", "linked", "excluded"] {
        let temp = tempdir().unwrap();
        let root = temp.path();
        let file = root.join("a.js");
        let original = "function run() {}";
        fs::write(&file, original).unwrap();
        let mut browser = Browser::new(root).unwrap();
        search(&mut browser, "run");
        assert!(browser.frame(60, 6).contains("1/1"));
        match change {
            "moved" => fs::write(&file, format!("\n{original}")).unwrap(),
            "same offset" => fs::write(&file, "//       run() {}").unwrap(),
            "excluded" => fs::write(root.join(".glimpseignore"), "a.js").unwrap(),
            _ => {
                let old = root.join("old");
                fs::rename(&file, &old).unwrap();
                if change == "linked" {
                    symlink(old, &file).unwrap();
                } else {
                    fs::write(&file, original).unwrap();
                }
            }
        }
        assert!(matches!(browser.handle(Key::Enter, 4), Action::Stay));
        assert!(browser.frame(80, 6).contains("Cannot open"), "{change}");
    }
}

#[test]
fn symbols_mark_invalid_files_partial_and_escape_labels() {
    let temp = tempdir().unwrap();
    let root = temp.path();
    fs::write(root.join("broken.ts"), "function demo(").unwrap();
    fs::write(root.join("binary.rs"), "demo\0").unwrap();
    fs::write(root.join("a\x1b[31m.py"), "def demo(): pass").unwrap();
    let mut browser = Browser::new(root).unwrap();
    search(&mut browser, "demo");
    let frame = browser.frame(80, 6);
    assert!(frame.contains("Partial") && frame.contains("1/1"));
    assert!(frame.contains("a\\x1b[31m.py:1") && !frame.contains("\x1b[31m"));
    assert!(browser.frame(10, 2).contains('!'));
    browser.handle(Key::Char('x'), 4);
    browser.handle(Key::Enter, 4);
    assert!(browser.frame(80, 6).contains("No matches"));
}
