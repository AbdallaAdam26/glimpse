use super::*;
use tempfile::{TempDir, tempdir};

fn fixture() -> (TempDir, Session, String) {
    let dir = tempdir().unwrap();
    let path = dir.path().join("example.rs");
    fs::write(&path, "base").unwrap();
    let mut session = Session::default();
    let doc = session.open(Some(path)).unwrap().unwrap();
    assert_eq!(doc.text, "base");
    (dir, session, doc.path)
}

#[test]
fn repeated_saves_preserve_exact_bytes_and_reject_stale_requests() {
    let (_dir, mut session, path) = fixture();
    let edit = "\u{feff}🦀 e\u{301}\r\nsecond\nlast\r";
    session.save(&path, "base", edit.into()).unwrap();
    assert!(session.save(&path, "base", "late".into()).is_err());
    assert_eq!(fs::read(&path).unwrap(), edit.as_bytes());
    session.save(&path, edit, String::new()).unwrap();
    assert_eq!(fs::read(&path).unwrap(), b"");
}

#[test]
fn cancel_and_failed_open_keep_previous_authorization() {
    let (dir, mut session, path) = fixture();
    assert!(session.open(None).unwrap().is_none());
    let bad = dir.path().join("binary");
    let missing = session.open(Some(bad.clone())).err().unwrap();
    assert_eq!(missing.kind(), std::io::ErrorKind::NotFound);
    assert!(missing.to_string().contains("Choose it again"));
    for bytes in [&[0xff][..], b"x\0y"] {
        fs::write(&bad, bytes).unwrap();
        let error = session.open(Some(bad.clone())).err().unwrap();
        assert!(error.to_string().contains("UTF-8"));
        if bytes == [0xff] {
            assert!(error.to_string().contains("convert a copy"));
        }
    }
    assert!(session.open(Some(dir.path().into())).is_err());
    session.save(&path, "base", "kept".into()).unwrap();
    assert_eq!(fs::read(&path).unwrap(), b"kept");
}

#[test]
fn only_the_latest_selection_is_authorized() {
    let (dir, mut session, path) = fixture();
    let second = dir.path().join("other");
    fs::write(&second, "base").unwrap();
    let other = second.canonicalize().unwrap();
    assert!(
        session
            .save(other.to_str().unwrap(), "base", "x".into())
            .is_err()
    );
    session.open(Some(second)).unwrap();
    assert!(session.save(&path, "base", "x".into()).is_err());
    assert_eq!(fs::read(path).unwrap(), b"base");
    assert_eq!(fs::read(other).unwrap(), b"base");
}

#[test]
fn external_edits_survive_even_if_caller_guesses_new_text() {
    let (dir, mut session, path) = fixture();
    for change in ["BASE", "base longer", ""] {
        fs::write(&path, change).unwrap();
        for original in ["base", change] {
            assert!(session.save(&path, original, "local".into()).is_err());
            assert_eq!(fs::read(&path).unwrap(), change.as_bytes());
        }
    }
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
}

#[test]
fn missing_and_replaced_files_are_not_overwritten() {
    let (dir, mut session, path) = fixture();
    fs::rename(&path, dir.path().join("moved")).unwrap();
    assert!(session.save(&path, "base", "edit".into()).is_err());
    assert!(!Path::new(&path).exists());
    fs::write(&path, "base").unwrap();
    assert!(session.save(&path, "base", "edit".into()).is_err());
    assert_eq!(fs::read(path).unwrap(), b"base");
}

#[cfg(unix)]
#[test]
fn symlink_substitution_cannot_redirect_a_save() {
    let (dir, mut session, path) = fixture();
    let moved = dir.path().join("moved");
    fs::rename(&path, &moved).unwrap();
    std::os::unix::fs::symlink(&moved, &path).unwrap();
    assert!(session.save(&path, "base", "edit".into()).is_err());
    assert!(Path::new(&path).is_symlink());
    assert_eq!(fs::read(moved).unwrap(), b"base");
}

#[cfg(unix)]
#[test]
fn read_only_and_executable_modes_are_respected() {
    use std::os::unix::fs::PermissionsExt;
    let (_dir, mut session, path) = fixture();
    fs::set_permissions(&path, fs::Permissions::from_mode(0o444)).unwrap();
    assert!(session.save(&path, "base", "edit".into()).is_err());
    assert_eq!(fs::read(&path).unwrap(), b"base");
    fs::set_permissions(&path, fs::Permissions::from_mode(0o750)).unwrap();
    session.save(&path, "base", "edit".into()).unwrap();
    assert_eq!(
        fs::metadata(path).unwrap().permissions().mode() & 0o777,
        0o750
    );
}

#[test]
fn shared_fixture_opens_verbatim_and_rejects_a_replaced_source() {
    let original = include_str!("../../../../../crates/core/tests/fixtures/navigation.ts");
    let (dir, mut session, path) = fixture();
    fs::write(&path, original).unwrap();
    let doc = session.open(Some(path.clone().into())).unwrap().unwrap();
    assert_eq!(doc.text, original);
    fs::rename(&path, dir.path().join("prior")).unwrap();
    fs::write(&path, original).unwrap();
    assert!(session.save(&path, original, "replacement".into()).is_err());
    assert_eq!(fs::read_to_string(path).unwrap(), original);
}

#[test]
fn tabs_keep_their_baseline_and_only_the_active_one_saves() {
    let (dir, mut session, first) = fixture();
    let second = dir.path().join("other");
    fs::write(&second, "other").unwrap();
    let second = session.open(Some(second)).unwrap().unwrap().path;
    assert!(session.save(&first, "base", "x".into()).is_err());
    session.switch(&first).unwrap();
    assert!(session.save(&second, "other", "x".into()).is_err());
    session.save(&first, "base", "first".into()).unwrap();
    session.switch(&second).unwrap();
    fs::write(&first, "elsewhere").unwrap();
    session.switch(&first).unwrap();
    assert!(session.save(&first, "first", "lost".into()).is_err());
    assert_eq!(fs::read(&first).unwrap(), b"elsewhere");

    session.close(Some(&first));
    assert!(session.active_path().is_none());
    assert!(session.switch(&first).is_err());
    session.switch(&second).unwrap();
    session.close(None);
    assert!(session.switch(&second).is_err());
}

#[test]
fn open_files_are_limited_but_known_ones_still_open() {
    let (dir, mut session, first) = fixture();
    for number in 1..OPEN_LIMIT {
        let path = dir.path().join(number.to_string());
        fs::write(&path, "x").unwrap();
        session.open(Some(path)).unwrap();
    }
    let extra = dir.path().join("extra");
    fs::write(&extra, "x").unwrap();
    assert!(session.open(Some(extra.clone())).is_err());
    session.open(Some(first.clone().into())).unwrap();
    session.close(Some(&first));
    session.open(Some(extra)).unwrap();
}
