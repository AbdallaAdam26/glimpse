use super::*;
use serde_json::Value;
use std::{env, process::Command};

const PHASE: &str = "GLIMPSE_CHECKPOINT_TEST_PHASE";
const DRAFT: &str = "\u{feff}未保存 🦀\r\nsecond\rthird\n";

fn child(kind: Kind, phase: &str) {
    let base = env::current_dir().unwrap();
    let workspace = base.join("project");
    let file = workspace.join("例.py");
    let path = file.to_str().unwrap();
    let mut session = Session::default();
    session.open(Some(file.clone())).unwrap();
    assert!(session.list_history(path).unwrap().is_empty());
    let run = |request| {
        access(
            kind,
            &session,
            path,
            &base.join("local"),
            Some(&workspace),
            request,
        )
        .unwrap()
    };
    let current = run(Request::Load);
    let snapshot = match phase {
        "save" => run(Request::Save {
            revision: current.revision,
            text: DRAFT.into(),
        }),
        "reopen" => current,
        "clear" => {
            assert_eq!(current.text.as_deref(), Some(DRAFT));
            run(Request::Clear {
                revision: current.revision,
            })
        }
        _ => panic!("Unknown checkpoint test phase"),
    };
    assert!(session.list_history(path).unwrap().is_empty());
    println!("checkpoint={}", json!(snapshot));
}

fn invoke(f: &Fixture, phase: &str) -> Value {
    let result = Command::new(env::current_exe().unwrap())
        .args([
            "--exact",
            match f.kind {
                Kind::Checkpoint => "checkpoint::tests::restart::process_restart",
                Kind::Recovery => "checkpoint::tests::restart::recovery_process_restart",
            },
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
    let output = String::from_utf8(result.stdout).unwrap();
    let snapshot = output
        .lines()
        .find_map(|line| line.split_once("checkpoint="))
        .expect("missing child snapshot")
        .1;
    serde_json::from_str(snapshot).unwrap()
}

#[test]
fn process_restart() {
    if let Ok(phase) = env::var(PHASE) {
        return child(Kind::Checkpoint, &phase);
    }
    exercise(&mut Fixture::new());
}

#[test]
fn recovery_process_restart() {
    if let Ok(phase) = env::var(PHASE) {
        return child(Kind::Recovery, &phase);
    }
    let mut f = Fixture::new();
    let manual = f.save(&f.load().revision, "manual only").unwrap();
    f.kind = Kind::Recovery;
    assert_eq!(f.load().text, None);
    exercise(&mut f);
    f.session.open(Some(f.path.clone().into())).unwrap();
    f.kind = Kind::Checkpoint;
    assert_eq!(f.load(), manual);
}

fn exercise(f: &mut Fixture) {
    f.session.save(&f.path, "disk", "base".into()).unwrap();
    let history = f.session.list_history(&f.path).unwrap();
    assert_eq!(history.len(), 1);
    let stale = f.load();
    let saved = invoke(f, "save");
    assert_eq!(saved["text"], DRAFT);
    assert!(saved["savedAt"].as_u64().unwrap() > 0);
    assert_eq!(invoke(f, "reopen"), saved);
    assert!(f.save(&stale.revision, "stale").is_err());
    assert!(f.clear(&stale.revision).is_err());
    let current = f.load();
    assert_eq!(json!(current), saved);
    assert_eq!(fs::read_to_string(&f.path).unwrap(), "base");
    assert_eq!(
        json!(f.session.list_history(&f.path).unwrap()),
        json!(history)
    );
    assert_eq!(
        f.session.read_history(&f.path, &history[0].id).unwrap(),
        "disk"
    );

    fs::rename(&f.path, f.workspace.join("old.py")).unwrap();
    fs::write(&f.path, "replacement").unwrap();
    assert!(f.run(Request::Load).is_err());
    assert!(f.save(&current.revision, "wrong identity").is_err());
    assert!(f.clear(&current.revision).is_err());
    assert_eq!(invoke(f, "reopen"), saved);
    let cleared = invoke(f, "clear");
    assert_eq!(cleared["text"], Value::Null);
    assert_eq!(cleared["savedAt"], Value::Null);
    assert_ne!(cleared["revision"], saved["revision"]);
    assert_eq!(invoke(f, "reopen"), cleared);
    assert_eq!(fs::read_to_string(&f.path).unwrap(), "replacement");
    assert_eq!(
        fs::read_to_string(f.workspace.join("old.py")).unwrap(),
        "base"
    );
}
