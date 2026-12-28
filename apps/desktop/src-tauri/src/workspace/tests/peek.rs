mod revalidation;

use super::*;

#[test]
fn peek_returns_exact_text_without_granting_access_or_changing_history() {
    let (_temp, root, workspace, id) = fixture();
    let active = root.join("active.ts");
    let target = root.join("lib/helper.ts");
    fs::create_dir(root.join("lib")).unwrap();
    let text = "\u{feff}const label = '🦀'\r\n";
    fs::write(&active, "before").unwrap();
    fs::write(&target, text).unwrap();
    let mut session = Session::default();
    workspace.open(&id, "active.ts", &mut session).unwrap();
    let path = active.to_str().unwrap();
    session.save(path, "before", "saved".into()).unwrap();
    let history = session.list_history(path).unwrap();
    let peek = workspace.peek(&id, "lib/helper.ts").unwrap();
    assert_eq!(
        serde_json::to_value(peek).unwrap(),
        json!({"relativePath": "lib/helper.ts", "text": text})
    );
    let other = target.to_str().unwrap();
    assert!(session.save(other, text, "edit".into()).is_err());
    assert!(session.list_history(other).is_err());
    assert_eq!(fs::read_to_string(target).unwrap(), text);
    assert_eq!(session.list_history(path).unwrap().len(), 1);
    assert_eq!(
        session.read_history(path, &history[0].id).unwrap(),
        "before"
    );
    session.save(path, "saved", "next".into()).unwrap();
    assert_eq!(fs::read_to_string(active).unwrap(), "next");
}

#[test]
fn peek_of_active_file_never_refreshes_the_conflict_baseline() {
    let (_temp, root, workspace, id) = fixture();
    let file = root.join("active");
    fs::write(&file, "original").unwrap();
    let mut session = Session::default();
    workspace.open(&id, "active", &mut session).unwrap();
    fs::write(&file, "external").unwrap();
    assert_eq!(workspace.peek(&id, "active").unwrap().text, "external");
    for original in ["original", "external"] {
        assert!(
            session
                .save(file.to_str().unwrap(), original, "edit".into())
                .is_err()
        );
    }
    assert_eq!(fs::read_to_string(file).unwrap(), "external");
}

#[test]
fn peek_caps_bytes_without_truncation_or_reducing_the_open_limit() {
    let (_temp, root, workspace, id) = fixture();
    let file = root.join("code");
    let mut text = "é".repeat(256 * 1024);
    fs::write(&file, &text).unwrap();
    assert_eq!(workspace.peek(&id, "code").unwrap().text, text);
    text.push('x');
    fs::write(&file, &text).unwrap();
    assert!(
        workspace
            .peek(&id, "code")
            .err()
            .unwrap()
            .to_string()
            .contains("512 KiB")
    );
    let opened = workspace
        .open(&id, "code", &mut Session::default())
        .unwrap();
    assert_eq!(serde_json::to_value(opened).unwrap()["text"], text);
}

#[test]
fn peek_rejects_binary_and_invalid_utf8_but_accepts_empty_files() {
    let (_temp, root, workspace, id) = fixture();
    let path = root.join("data");
    for bytes in [b"abc\0xyz".as_slice(), &[0xc3, 0x28]] {
        fs::write(&path, bytes).unwrap();
        assert!(workspace.peek(&id, "data").is_err());
    }
    fs::write(path, "").unwrap();
    assert_eq!(workspace.peek(&id, "data").unwrap().text, "");
}

#[test]
fn peek_checks_policy_and_live_ignore_rules_even_without_listing() {
    let (_temp, root, workspace, id) = fixture();
    fs::create_dir(root.join("lib")).unwrap();
    fs::write(root.join(".env"), "fixture").unwrap();
    let file = root.join("lib/helper.ts");
    fs::write(&file, "helper").unwrap();
    for path in [
        "",
        "lib",
        ".env",
        "lib/../lib/helper.ts",
        "../project/lib/helper.ts",
        "lib\\helper.ts",
        file.to_str().unwrap(),
    ] {
        assert!(workspace.peek(&id, path).is_err(), "{path}");
    }
    assert!(workspace.peek(&id, "lib/helper.ts").is_ok());
    fs::write(root.join("lib/.gitignore"), "*.ts\n").unwrap();
    assert!(workspace.peek(&id, "lib/helper.ts").is_err());
    fs::write(root.join("lib/.gitignore"), "!helper.ts\n").unwrap();
    fs::write(root.join(".gitignore"), "lib/\n").unwrap();
    assert!(workspace.peek(&id, "lib/helper.ts").is_err());
}

#[test]
fn peek_rejects_stale_ids_even_when_reselecting_the_same_root() {
    let (_temp, root, mut workspace, id) = fixture();
    fs::write(root.join("example"), "fixture").unwrap();
    let next = workspace.select(Some(root)).unwrap().unwrap();
    assert!(workspace.peek(&id, "example").is_err());
    assert_eq!(workspace.peek(&next.id, "example").unwrap().text, "fixture");
}

#[cfg(unix)]
#[test]
fn peek_rechecks_links_and_root_identity_after_success() {
    use std::os::unix::fs::symlink;
    let (temp, root, workspace, id) = fixture();
    let outside = temp.path().join("outside");
    fs::create_dir(&outside).unwrap();
    fs::write(outside.join("code"), "outside").unwrap();
    let sub = root.join("lib");
    fs::create_dir(&sub).unwrap();
    fs::write(sub.join("code"), "inside").unwrap();
    assert_eq!(workspace.peek(&id, "lib/code").unwrap().text, "inside");
    fs::rename(sub.join("code"), sub.join("original")).unwrap();
    symlink(outside.join("code"), sub.join("code")).unwrap();
    assert!(workspace.peek(&id, "lib/code").is_err());
    fs::hard_link(outside.join("code"), sub.join("alias")).unwrap();
    assert!(workspace.peek(&id, "lib/alias").is_err());
    fs::rename(&sub, root.join("moved")).unwrap();
    symlink(&outside, &sub).unwrap();
    assert!(workspace.peek(&id, "lib/code").is_err());
    fs::rename(&root, temp.path().join("previous")).unwrap();
    fs::create_dir_all(&sub).unwrap();
    fs::write(sub.join("code"), "replacement").unwrap();
    assert!(workspace.peek(&id, "lib/code").is_err());
}
