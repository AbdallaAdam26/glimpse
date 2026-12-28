use super::*;

const RELATIVE: &str = "src/label.ts";
const SOURCE: &str = "export const label = '🌱'";

fn create(root: &std::path::Path) -> PathBuf {
    fs::create_dir_all(root.join("src")).unwrap();
    let path = root.join(RELATIVE);
    fs::write(&path, SOURCE).unwrap();
    path
}

#[test]
fn switching_roots_with_identical_paths_requires_a_fresh_open() {
    let (_temp, root, mut workspace, id) = fixture();
    let first = create(&root);
    let other = root.with_file_name("other");
    let second = create(&other);
    let mut session = Session::default();
    workspace.open(&id, RELATIVE, &mut session).unwrap();
    let review = |workspace: &Workspace, grant: &str, path: &std::path::Path, session: &Session| {
        workspace.explanation_preflight(grant, path.to_str().unwrap(), RELATIVE, session)
    };
    review(&workspace, &id, &first, &session).unwrap();
    assert!(workspace.select(None).unwrap().is_none());
    review(&workspace, &id, &first, &session).unwrap();
    let next = workspace.select(Some(other)).unwrap().unwrap().id;
    assert!(review(&workspace, &id, &first, &session).is_err());
    assert!(review(&workspace, &next, &first, &session).is_err());
    assert!(review(&workspace, &next, &second, &session).is_err());
    workspace.open(&next, RELATIVE, &mut session).unwrap();
    review(&workspace, &next, &second, &session).unwrap();
    assert!(review(&workspace, &id, &first, &session).is_err());
}

#[test]
fn replacing_the_root_invalidates_review_even_when_the_active_file_moves_back() {
    let (_temp, root, workspace, id) = fixture();
    let file = create(&root);
    let mut session = Session::default();
    workspace.open(&id, RELATIVE, &mut session).unwrap();
    let review =
        || workspace.explanation_preflight(&id, file.to_str().unwrap(), RELATIVE, &session);
    review().unwrap();
    let moved = root.with_file_name("previous");
    fs::rename(&root, &moved).unwrap();
    fs::create_dir(&root).unwrap();
    fs::rename(moved.join("src"), root.join("src")).unwrap();
    session.verify_active(file.to_str().unwrap()).unwrap();
    assert!(review().is_err());
}

#[test]
fn review_reloads_nested_rules_and_root_denials_between_checks() {
    let (_temp, root, workspace, id) = fixture();
    let file = create(&root);
    let mut session = Session::default();
    workspace.open(&id, RELATIVE, &mut session).unwrap();
    let review =
        || workspace.explanation_preflight(&id, file.to_str().unwrap(), RELATIVE, &session);
    review().unwrap();
    let nested = root.join("src/.gitignore");
    fs::write(&nested, "label.ts\n").unwrap();
    assert!(review().is_err());
    fs::write(&nested, "!label.ts\n").unwrap();
    review().unwrap();
    fs::write(root.join(".glimpseignore"), "src/\n").unwrap();
    assert!(review().is_err());
}

#[test]
fn review_tracks_native_saves_and_leaves_in_place_conflicts_for_save_checks() {
    let (_temp, root, workspace, id) = fixture();
    let file = create(&root);
    let path = file.to_str().unwrap();
    let mut session = Session::default();
    workspace.open(&id, RELATIVE, &mut session).unwrap();
    let review = |session: &Session| {
        json!(
            workspace
                .explanation_preflight(&id, path, RELATIVE, session)
                .unwrap()
        )
    };
    let statuses = review(&session);
    session.save(path, SOURCE, "saved".into()).unwrap();
    assert_eq!(review(&session), statuses);
    fs::write(&file, "other").unwrap();
    assert_eq!(review(&session), statuses);
    assert!(session.save(path, "saved", "draft".into()).is_err());
    assert_eq!(fs::read_to_string(file.as_path()).unwrap(), "other");
    assert_eq!(session.list_history(path).unwrap().len(), 1);
    fs::rename(&file, root.join("old.ts")).unwrap();
    fs::write(&file, "saved").unwrap();
    assert!(
        workspace
            .explanation_preflight(&id, path, RELATIVE, &session)
            .is_err()
    );
    workspace.open(&id, RELATIVE, &mut session).unwrap();
    assert_eq!(review(&session), statuses);
}
