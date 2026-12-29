use super::*;
use crate::settings::tests::reading_keys::{custom, defaults};
use serde_json::{json, to_value};
use std::fs;
use tempfile::tempdir;

fn profile(name: &str) -> Value {
    json!({"name":name,"settings":{"defaultLevel":3,"fontSize":14}})
}

#[test]
fn missing_store_is_read_only_and_saves_are_independent_of_live_settings() {
    let temp = tempdir().unwrap();
    let dir = temp.path().join("app");
    let empty = load(&dir).unwrap();
    assert_eq!(
        to_value(&empty).unwrap(),
        json!({"revision":empty.revision,"profiles":[]})
    );
    assert!(!dir.exists());
    let saved = save(
        &dir,
        &empty.revision,
        json!([profile("  Quiet　"), profile("quiet")]),
    )
    .unwrap();
    assert_eq!(
        to_value(load(&dir).unwrap()).unwrap(),
        json!({
            "revision":saved.revision,"profiles":[profile("Quiet"),profile("quiet")]
        })
    );
    assert!(!dir.join("reader-settings.json").exists());
    assert!(!dir.join("appearance.json").exists());
}

#[test]
fn twelve_full_profiles_round_trip_and_defaults_stay_compact() {
    let temp = tempdir().unwrap();
    let dir = temp.path();
    let profiles: Vec<_> = ('a'..='l').map(|letter| json!({
        "name":format!("{}{letter}", "🦀".repeat(39)),
        "settings":{
            "defaultLevel":4,"fontSize":24,"fontFamily":"courier","lineSpacing":"relaxed",
            "ligatures":true,"smartPairs":true,"previewLines":5,"evidenceRows":10,"blockSummaries":false,"summaryPlacement":"inline",
            "contextSide":"left","readingKeys":custom(),"explanationSize":20,
            "localCompletions":true,"symbolBreadcrumbs":true,"peekInsights":false,"tradeoffHints":false,
            "blockTreatment":"bordered","focusDimming":"medium","contextLimitKiB":128,
            "display":{"wrap":true,"lineNumbers":"relative","activeLine":false,"whitespace":"trailing",
                "cursorStyle":"underline","readingWidth":120,"tabWidths":{"default":8,"javascript":2,"typescript":2,"python":4,"rust":8}}
        }
    })).collect();
    let saved = save(dir, &load(dir).unwrap().revision, json!(profiles)).unwrap();
    assert_eq!(
        to_value(load(dir).unwrap()).unwrap(),
        json!({"revision":saved.revision,"profiles":profiles})
    );
    let size = fs::metadata(dir.join(FILE)).unwrap().len();
    assert!(size > 9 * 1024 && size <= LIMIT);
    let mut file = profile("Reader");
    file["settings"]["summaryPlacement"] = json!("file");
    file["settings"]["evidenceRows"] = json!(0);
    let saved = save(dir, &saved.revision, json!([file])).unwrap();
    assert_eq!(
        to_value(load(dir).unwrap().profiles).unwrap(),
        json!([file])
    );
    let mut legacy = profile("Reader");
    legacy["settings"]["ligatures"] = json!(false);
    legacy["settings"]["smartPairs"] = json!(false);
    legacy["settings"]["previewLines"] = json!(3);
    legacy["settings"]["evidenceRows"] = json!(5);
    legacy["settings"]["explanationSize"] = json!(13);
    legacy["settings"]["readingKeys"] = defaults();
    legacy["settings"]["blockTreatment"] = json!("minimal");
    legacy["settings"]["blockSummaries"] = json!(true);
    let compact = save(dir, &saved.revision, json!([legacy])).unwrap();
    assert_eq!(
        to_value(compact.profiles).unwrap(),
        json!([profile("Reader")])
    );
    assert_eq!(
        to_value(load(dir).unwrap().profiles).unwrap(),
        json!([profile("Reader")])
    );
}

#[test]
fn malformed_inputs_do_not_replace_the_last_valid_list() {
    let temp = tempdir().unwrap();
    let dir = temp.path();
    let saved = save(dir, &load(dir).unwrap().revision, json!([profile("A")])).unwrap();
    let before = fs::read(dir.join(FILE)).unwrap();
    let too_many: Vec<_> = (0..13).map(|n| profile(&n.to_string())).collect();
    for invalid in [
        Value::Null,
        json!({}),
        json!(too_many),
        json!([profile("")]),
        json!([profile("　 ")]),
        json!([profile("a\n")]),
        json!([profile("a\u{85}b")]),
        json!([profile(&"🦀".repeat(41))]),
        json!([profile("A"), profile(" A ")]),
        json!([["A", {"defaultLevel":3,"fontSize":14}]]),
        json!([{"name":"A","settings":[3,14]}]),
        json!([{"name":"A","settings":{"defaultLevel":0,"fontSize":14}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":25}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"display":null}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"display":{
            "wrap":false,"lineNumbers":"absolute","activeLine":true,"whitespace":"off","cursorStyle":"standard"
        }}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"display":{
            "wrap":false,"lineNumbers":"absolute","activeLine":true,"whitespace":"off","readingWidth":90
        }}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"smartPairs":1}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"localCompletions":false}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"previewLines":0}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"evidenceRows":4}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"explanationSize":11}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"explanationSize":21}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"readingKeys":null}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"blockTreatment":"plain"}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"summaryPlacement":"bottom"}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"contextSide":"right"}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"contextSide":null}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"symbolBreadcrumbs":false}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"peekInsights":true}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"tradeoffHints":true}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"theme":"dark"}}]),
        json!([{"name":"A","settings":{"defaultLevel":3,"fontSize":14},"path":"file"}]),
    ] {
        assert!(save(dir, &saved.revision, invalid).is_err());
    }
    assert_eq!(fs::read(dir.join(FILE)).unwrap(), before);
}

#[test]
fn malformed_disk_data_is_never_repaired_by_loading_or_saving() {
    let temp = tempdir().unwrap();
    let dir = temp.path();
    for bytes in [
        b"{".to_vec(),
        br#"{"generation":1,"profiles":[],"text":"extra"}"#.to_vec(),
        br#"{"generation":1,"profiles":[],"profiles":[]}"#.to_vec(),
        br#"{"generation":1,"profiles":[{"name":"A","settings":[3,14]}]}"#.to_vec(),
        br#"{"generation":1,"profiles":[{"name":"A","settings":{"defaultLevel":3,"fontSize":14,"fontSize":16}}]}"#.to_vec(),
        serde_json::to_vec(&json!({"generation":1,"profiles":[profile("A"),profile("A")]})).unwrap(),
        serde_json::to_vec(&json!({"generation":1,"profiles":[profile(" A")]})).unwrap(),
        format!(r#"{{"generation":1,"profiles":[]}}{}"#," ".repeat(LIMIT as usize)).into_bytes(),
    ] {
        fs::write(dir.join(FILE), &bytes).unwrap();
        assert!(load(dir).is_err());
        assert!(save(dir, &revision(&bytes), json!([])).is_err());
        assert_eq!(fs::read(dir.join(FILE)).unwrap(), bytes);
    }
}

#[test]
fn concurrent_and_stale_writers_cannot_overwrite_or_replay() {
    let temp = tempdir().unwrap();
    let dir = temp.path();
    let base = load(dir).unwrap();
    let lock = records::lock_record(dir, FILE, BUSY).unwrap();
    assert_eq!(save(dir, &base.revision, json!([])).unwrap_err(), BUSY);
    assert!(!dir.join(FILE).exists());
    drop(lock);
    let first = save(dir, &base.revision, json!([profile("one")])).unwrap();
    assert_eq!(save(dir, &base.revision, json!([])).unwrap_err(), CONFLICT);
    let cleared = save(dir, &first.revision, json!([])).unwrap();
    let latest = save(dir, &cleared.revision, json!([profile("one")])).unwrap();
    assert_ne!(first.revision, latest.revision);
    assert_eq!(save(dir, &first.revision, json!([])).unwrap_err(), CONFLICT);
    assert_eq!(load(dir).unwrap().revision, latest.revision);
}

#[cfg(unix)]
#[test]
fn links_cannot_redirect_profile_data_or_writer_locks() {
    use std::os::unix::fs::symlink;
    let temp = tempdir().unwrap();
    let target = temp.path().join("target");
    fs::write(&target, "untouched").unwrap();
    for name in [FILE, "reader-profiles.json.lock"] {
        let dir = temp.path().join(name);
        fs::create_dir(&dir).unwrap();
        let base = load(&dir).unwrap();
        symlink(&target, dir.join(name)).unwrap();
        assert_eq!(load(&dir).is_err(), name == FILE);
        assert!(save(&dir, &base.revision, json!([])).is_err());
    }
    assert_eq!(fs::read_to_string(target).unwrap(), "untouched");
}

#[test]
fn only_one_writer_can_commit_a_shared_revision() {
    use std::{sync::Barrier, thread};
    let temp = tempdir().unwrap();
    let dir = temp.path();
    let initial = load(dir).unwrap();
    let start = Barrier::new(2);
    let start = &start;
    let revision = &initial.revision;
    let [a, b] = thread::scope(|scope| {
        let writers = ["A", "B"].map(|name| {
            scope.spawn(move || {
                let list = json!([profile(name)]);
                start.wait();
                save(dir, revision, list)
            })
        });
        writers.map(|w| w.join().unwrap())
    });
    let winner = match (a, b) {
        (Ok(saved), Err(BUSY | CONFLICT)) | (Err(BUSY | CONFLICT), Ok(saved)) => saved,
        other => panic!("Expected exactly one successful writer, got {other:?}"),
    };
    assert_eq!(
        to_value(load(dir).unwrap()).unwrap(),
        to_value(winner).unwrap()
    );
}
