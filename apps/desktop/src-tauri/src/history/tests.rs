use super::*;

#[test]
fn evicts_oldest_versions_and_never_reuses_cleared_ids() {
    let mut history = History::default();
    history.record("oldest".into());
    let first = history.list().remove(0);
    for i in 1..=MAX_VERSIONS {
        history.record(i.to_string());
    }
    let entries = history.list();
    assert_eq!(entries.len(), MAX_VERSIONS);
    assert!(history.read(&first.id).is_err());
    assert_eq!(
        history.read(&entries[0].id).unwrap(),
        MAX_VERSIONS.to_string()
    );
    assert_eq!(history.read(&entries[MAX_VERSIONS - 1].id).unwrap(), "1");
    history.clear();
    history.record(String::new());
    assert!(history.read(&first.id).is_err());
    assert!(history.read(&entries[0].id).is_err());
}

#[test]
fn byte_budget_counts_utf8_and_keeps_the_newest_contiguous_versions() {
    let mut history = History::default();
    for text in ["a", "large", "🦀", "b"] {
        history.record(text.into());
    }
    history.trim(5);
    let entries = history.list();
    assert_eq!(entries.len(), 2);
    assert_eq!(entries[0].size, 1);
    assert_eq!(entries[1].size, 4);
    assert_eq!(history.read(&entries[1].id).unwrap(), "🦀");
}

#[test]
fn ipc_list_contains_only_version_metadata_in_epoch_milliseconds() {
    use tauri::ipc::{InvokeResponseBody, IpcResponse};

    let mut history = History::default();
    let now = || {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_millis()
    };
    let start = now();
    history.record("🦀".into());
    let versions = history.list();
    let saved_at = versions[0].saved_at;
    assert!((start..=now()).contains(&u128::from(saved_at)));
    let InvokeResponseBody::Json(json) = versions.body().unwrap() else {
        panic!("expected JSON");
    };
    assert_eq!(
        json,
        format!(r#"[{{"id":"1","savedAt":{saved_at},"size":4}}]"#)
    );
}
