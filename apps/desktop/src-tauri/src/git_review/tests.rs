use super::*;
use std::{
    fs,
    path::PathBuf,
    time::{Duration, Instant},
};

const HEAD: &str = "7c88ace2e9c3a3c26a4becaf488744352f448caa";
const NAME: &str = "-fixture[1].ts";

fn fixture() -> (tempfile::TempDir, PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().canonicalize().unwrap();
    let metadata = root.join(".git");
    fs::create_dir_all(metadata.join("refs/heads")).unwrap();
    fs::write(metadata.join("HEAD"), "ref: refs/heads/topic/test\n").unwrap();
    fs::create_dir_all(metadata.join("refs/heads/topic")).unwrap();
    fs::write(metadata.join("refs/heads/topic/test"), format!("{HEAD}\n")).unwrap();
    for (id, data) in [
        (
            "3367afdbbf91e638efe983616377c60477cc6612",
            "789c4bcac94f523061c8cf49e10200155a033d",
        ),
        (
            "067b4eec6e8ca887021c5317560bfa53ef384622",
            "789c2b294a4d5530376130343030333151d04dcbac28292d4a8d368cd52b2966304e5f7f7bffc46716ef5f362726971f63293f932664686400040a399979d958e501dc322108",
        ),
        (
            HEAD,
            "789c05c1cb0d8020100540cf544109fcf6d30e6c1e91039ae85eecde19bbf75e1e490e7f80985846038ca1d65525956c54b310a7313b55ccaa8d4b09e1fd2e3fe1cbc20f9f871373",
        ),
    ] {
        let folder = metadata.join("objects").join(&id[..2]);
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join(&id[2..]), hex::decode(data).unwrap()).unwrap();
    }
    fs::write(root.join(NAME), "new\n").unwrap();
    (dir, root)
}

#[test]
fn literal_active_file_and_raw_blob_ignore_worktree_drivers() {
    let (_dir, root) = fixture();
    fs::write(root.join(".git/config"), "[diff]\n external = unavailable\n[filter \"test\"]\n required = true\n smudge = unavailable\n[core]\n fsmonitor = unavailable\n").unwrap();
    fs::write(root.join(".gitattributes"), "*.ts filter=test diff=test\n").unwrap();
    let state = Mutex::new(Session::default());
    let file = root.join(NAME);
    state.lock().unwrap().open(Some(file.clone())).unwrap();
    let result = compare(&state, file.to_str().unwrap(), repository::read).unwrap();
    assert_eq!(result.branch.as_deref(), Some("topic/test"));
    assert_eq!(result.commit.as_deref(), Some(HEAD));
    assert_eq!(result.text.as_deref(), Some("old\n"));
    assert_eq!(fs::read_to_string(file).unwrap(), "new\n");
    assert!(!root.join(".git/index").exists());
}

#[test]
fn detached_missing_and_unborn_are_distinct() {
    let (_dir, root) = fixture();
    fs::write(root.join(".git/HEAD"), format!("{HEAD}\n")).unwrap();
    let snapshot = repository::read(&root.join("missing")).unwrap();
    assert_eq!(snapshot.branch, None);
    assert_eq!(snapshot.commit.as_deref(), Some(HEAD));
    assert_eq!(snapshot.text, None);
    fs::write(root.join(".git/HEAD"), "ref: refs/heads/new\n").unwrap();
    let snapshot = repository::read(&root.join(NAME)).unwrap();
    assert_eq!(snapshot.branch.as_deref(), Some("new"));
    assert!(snapshot.commit.is_none() && snapshot.text.is_none());
}

#[test]
fn refuses_link_metadata_and_redirected_repository() {
    let (_dir, root) = fixture();
    assert!(repository::read(&root.join("link")).is_err());
    assert!(repository::read(&root.join(".git/HEAD")).is_err());
    fs::create_dir(root.join("nested")).unwrap();
    fs::write(root.join("nested/.git"), "gitdir: ../.git").unwrap();
    assert!(repository::read(&root.join("nested/file")).is_err());
}

#[test]
fn checks_active_path_before_access_and_generation_after_read() {
    let (_dir, root) = fixture();
    let state = Mutex::new(Session::default());
    let file = root.join(NAME);
    let expected = file.to_str().unwrap();
    state.lock().unwrap().open(Some(file.clone())).unwrap();
    assert_eq!(compare(&state, "other", |_| panic!()).unwrap_err(), STALE);
    let changed = compare(&state, expected, |p| {
        state.lock().unwrap().open(Some(file.clone())).unwrap();
        repository::read(p)
    });
    assert_eq!(changed.unwrap_err(), STALE);
}

#[test]
fn deadline_and_output_are_hard_limits() {
    let (_dir, root) = fixture();
    let mut git = runner::Git {
        root: &root,
        deadline: Instant::now(),
    };
    assert!(git.run(&["rev-parse", "HEAD"], 64).is_err());
    git.deadline = Instant::now() + Duration::from_secs(3);
    assert_eq!(
        git.run(&["rev-parse", "HEAD"], 2).unwrap_err(),
        runner::LARGE
    );
}
