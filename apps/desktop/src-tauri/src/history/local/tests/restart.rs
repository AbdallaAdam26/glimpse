use super::*;
use std::{env, process::Command};

const PHASE: &str = "GLIMPSE_LOCAL_REVISIONS_TEST_PHASE";
const TEXT: &str = "\u{feff}例 🦀\r\nsecond\r\n";

fn child(phase: &str) {
    let base = env::current_dir().unwrap();
    let workspace = base.join("project");
    let file = workspace.join("例.ts");
    let path = file.to_str().unwrap();
    let mut session = Session::default();
    session.open(Some(file.clone())).unwrap();
    let store = Store::new(&session, path, &base.join("local"), Some(&workspace));
    let current = store.list().unwrap();
    match phase {
        "save" => {
            assert!(current.entries.is_empty());
            let saved = store.save(&current.revision, TEXT.into()).unwrap();
            store.save(&saved.revision, "temporary".into()).unwrap();
        }
        "delete" => {
            assert_eq!(current.entries.len(), 2);
            let read = |i: usize| {
                store
                    .read(&current.revision, &current.entries[i].id)
                    .unwrap()
            };
            assert_eq!(read(0), "temporary");
            assert_eq!(read(1), TEXT);
            store
                .delete(&current.revision, &current.entries[0].id)
                .unwrap();
        }
        "reopen" => {
            assert_eq!(current.entries.len(), 1);
            let entry = &current.entries[0];
            assert_eq!(entry.size, TEXT.len());
            assert_eq!(store.read(&current.revision, &entry.id).unwrap(), TEXT);
        }
        _ => panic!("Unexpected test phase"),
    }
    assert!(session.list_history(path).unwrap().is_empty());
    assert_eq!(fs::read(&file).unwrap(), b"disk");
    println!("completed={phase}");
}

#[test]
fn process_restart() {
    if let Ok(phase) = env::var(PHASE) {
        return child(&phase);
    }
    let f = Fixture::new();
    let invoke = |phase: &str| {
        let result = Command::new(env::current_exe().unwrap())
            .args([
                "--exact",
                "history::local::tests::restart::process_restart",
                "--nocapture",
            ])
            .current_dir(f._root.path())
            .env_clear()
            .env(PHASE, phase)
            .output()
            .unwrap();
        assert!(
            result.status.success(),
            "{phase}: {}",
            String::from_utf8_lossy(&result.stderr)
        );
        assert!(String::from_utf8_lossy(&result.stdout).contains(&format!("completed={phase}")));
    };
    let store = f.store();
    let initial = store.list().unwrap();
    invoke("save");
    assert!(store.save(&initial.revision, "stale".into()).is_err());
    let saved = store.list().unwrap();
    invoke("delete");
    let kept = &saved.entries[1].id;
    assert!(store.read(&saved.revision, kept).is_err());
    assert!(store.delete(&saved.revision, kept).is_err());
    let after = store.list().unwrap();
    assert_ne!(saved.revision, after.revision);
    assert_eq!(json!(after.entries), json!([saved.entries[1]]));
    assert!(store.read(&after.revision, &saved.entries[0].id).is_err());
    invoke("reopen");
    assert_eq!(json!(store.list().unwrap()), json!(after));
}
