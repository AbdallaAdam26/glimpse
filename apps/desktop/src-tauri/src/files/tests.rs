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
fn history_tracks_only_successful_changes_in_reverse_save_order() {
    let (dir, mut session, path) = fixture();
    let text = "🦀\r\nα\n";
    assert!(session.list_history(&path).unwrap().is_empty());
    session.save(&path, "base", text.into()).unwrap();
    session.save(&path, text, text.into()).unwrap();
    session.save(&path, text, "latest".into()).unwrap();
    assert!(session.save(&path, text, "stale".into()).is_err());
    fs::write(&path, "external").unwrap();
    assert!(session.save(&path, "latest", "lost".into()).is_err());
    let entries = session.list_history(&path).unwrap();
    assert_eq!(entries.len(), 2);
    assert_eq!(entries[0].size, text.len());
    assert_eq!(session.read_history(&path, &entries[0].id).unwrap(), text);
    assert_eq!(session.read_history(&path, &entries[1].id).unwrap(), "base");
    assert_eq!(fs::read_to_string(path).unwrap(), "external");
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
}

#[test]
fn history_clear_is_scoped_and_leaves_the_save_baseline_intact() {
    let (_dir, mut session, path) = fixture();
    session.save(&path, "base", "one".into()).unwrap();
    let id = session.list_history(&path).unwrap().remove(0).id;
    assert!(session.clear_history("other").is_err());
    assert_eq!(session.read_history(&path, &id).unwrap(), "base");
    session.clear_history(&path).unwrap();
    assert!(session.list_history(&path).unwrap().is_empty());
    assert!(session.read_history(&path, &id).is_err());
    assert_eq!(fs::read_to_string(&path).unwrap(), "one");
    session.save(&path, "one", "two".into()).unwrap();
    assert!(session.read_history(&path, &id).is_err());
    let mut fresh = Session::default();
    fresh.open(Some(path.clone().into())).unwrap();
    assert!(fresh.list_history(&path).unwrap().is_empty());
}

#[test]
fn history_is_available_only_for_the_active_file() {
    let (dir, mut session, path) = fixture();
    session.save(&path, "base", "one".into()).unwrap();
    let id = session.list_history(&path).unwrap().remove(0).id;
    session.open(None).unwrap();
    assert!(session.open(Some(dir.path().join("missing"))).is_err());
    session.open(Some(path.clone().into())).unwrap();
    assert_eq!(session.read_history(&path, &id).unwrap(), "base");

    let other = dir.path().join("other");
    fs::write(&other, "other").unwrap();
    let second = session.open(Some(other)).unwrap().unwrap().path;
    assert!(session.list_history(&path).is_err());
    assert!(session.read_history(&path, &id).is_err());
    assert!(session.clear_history(&path).is_err());
    assert!(session.list_history(&second).unwrap().is_empty());
    session.save(&second, "other", "two".into()).unwrap();
    assert!(session.read_history(&second, &id).is_err());
    session.open(Some(path.clone().into())).unwrap();
    assert!(session.list_history(&path).unwrap().is_empty());
}

#[test]
fn reopening_a_replacement_at_the_same_path_drops_history() {
    let (dir, mut session, path) = fixture();
    session.save(&path, "base", "one".into()).unwrap();
    fs::rename(&path, dir.path().join("old")).unwrap();
    fs::write(&path, "one").unwrap();
    session.open(Some(path.clone().into())).unwrap();
    assert!(session.list_history(&path).unwrap().is_empty());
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
