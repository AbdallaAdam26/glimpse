use super::*;

impl Project {
    fn attach(&self, specifier: &str) -> io::Result<Peek> {
        self.workspace
            .import_attachment(&self.id, &self.source, specifier, &self.session)
    }
}

#[test]
fn returns_full_snapshot_and_rechecks_on_each_request() {
    for (ext, spec, invalid) in [
        ("ts", "./helper", "helper"),
        ("js", "./helper.js", "file:helper.js"),
        ("py", ".helper", "..helper"),
        ("rs", "self::helper", "crate::helper"),
    ] {
        let mut p = Project::new();
        let main = format!("src/main.{ext}");
        fs::write(p.root.join(&main), "active").unwrap();
        p.workspace.open(&p.id, &main, &mut p.session).unwrap();
        p.source = p.root.join(main).into_os_string().into_string().unwrap();
        p.session.set_source_read_only(true);
        let relative = format!("src/helper.{ext}");
        let target = p.root.join(&relative);
        for text in ["first\r\n例\r\n", "changed\n"] {
            fs::write(&target, text).unwrap();
            assert_eq!(
                json!(p.attach(spec).unwrap()),
                json!({"relativePath":relative,"text":text})
            );
        }
        assert!(p.attach(invalid).is_err());
        fs::write(p.root.join(".glimpseignore"), &relative).unwrap();
        assert!(p.attach(spec).is_err());
        assert!(p.session.list_history(&p.source).unwrap().is_empty());
        assert!(p.session.source_read_only());
    }
}

#[test]
fn attachment_enforces_whole_file_byte_limit_before_excerpt_selection() {
    let p = Project::new();
    let target = p.root.join("src/helper.ts");
    let mut text = "🦀".repeat(32768);
    fs::write(&target, &text).unwrap();
    assert_eq!(p.attach("./helper").unwrap().text, text);
    text.push('x');
    fs::write(&target, &text).unwrap();
    assert!(p.attach("./helper").is_err());
    assert_eq!(p.peek("./helper").unwrap().text, text);
    for invalid in [b"a\0b".as_slice(), &[0xff]] {
        fs::write(&target, invalid).unwrap();
        assert!(p.attach("./helper").is_err());
    }
}

#[test]
fn refuses_self_aliases_ambiguity_and_stale_grants() {
    let p = Project::new();
    let target = p.root.join("src/helper.ts");
    fs::write(&target, "content").unwrap();
    for spec in [
        "./main",
        "././main.ts",
        "../src/main",
        "../../src/helper",
        "/src/helper",
        "",
    ] {
        assert!(p.attach(spec).is_err(), "{spec}");
    }
    assert!(
        p.workspace
            .import_attachment("stale", &p.source, "./helper", &p.session)
            .is_err()
    );
    assert!(
        p.workspace
            .import_attachment(&p.id, target.to_str().unwrap(), "./main", &p.session)
            .is_err()
    );
    fs::write(p.root.join("src/helper.js"), "competitor").unwrap();
    assert!(p.attach("./helper").is_err());
    assert!(p.attach("./helper.ts").is_ok());
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(&target, p.root.join("src/link.ts")).unwrap();
        assert!(p.attach("./link.ts").is_err());
    }
    fs::hard_link(&p.source, p.root.join("src/alias.ts")).unwrap();
    assert!(p.attach("./alias.ts").is_err());
}

mod multiple;
