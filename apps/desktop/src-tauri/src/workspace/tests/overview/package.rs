use super::*;
use crate::workspace::overview::from_scan;

#[test]
fn only_the_exact_scanned_main_is_exposed() {
    let (_temp, root, workspace, id) = fixture();
    fs::create_dir(root.join("src")).unwrap();
    fs::write(root.join("src/読.ts"), "not returned").unwrap();
    fs::write(root.join("src/package.json"), r#"{"main":"src/読.ts"}"#).unwrap();
    assert!(snapshot(&workspace, &id).get("packageMain").is_none());
    for main in ["src/読.ts", "./src/読.ts"] {
        let manifest =
            json!({"main":main,"scripts":{"test":"unused"},"description":"not returned"});
        fs::write(root.join("package.json"), manifest.to_string()).unwrap();
        assert_eq!(
            snapshot(&workspace, &id),
            json!({
                "paths":["package.json","src/package.json","src/読.ts"],
                "readme":null,"packageMain":"src/読.ts","skipped":0,"truncated":false
            })
        );
    }
}

#[test]
fn malformed_or_inexact_main_leaves_filename_hints_available() {
    let (_temp, root, workspace, id) = fixture();
    fs::write(root.join("main.js"), "ok").unwrap();
    let manifest = root.join("package.json");
    for raw in [
        r#"["main.js"]"#,
        r#"{"main":null}"#,
        r#"{"main":123}"#,
        r#"{"main":["main.js"]}"#,
        r#"{"main":"main.js","ma\u0069n":"main.js"}"#,
        r#"{"main":"main.js"}{}"#,
        r#"{"exports":{"main":"main.js"}}"#,
        r#"{"main":"main.js",}"#,
    ] {
        fs::write(&manifest, raw).unwrap();
        let value = snapshot(&workspace, &id);
        assert!(value.get("packageMain").is_none(), "{raw}");
        assert_eq!(value["paths"], json!(["main.js", "package.json"]));
    }
    for main in [
        "",
        "main",
        "MAIN.js",
        "main.js ",
        "././main.js",
        "/main.js",
        "a/../main.js",
        "../main.js",
        ".\\main.js",
        "C:/main.js",
    ] {
        fs::write(&manifest, json!({"main":main}).to_string()).unwrap();
        assert!(
            snapshot(&workspace, &id).get("packageMain").is_none(),
            "{main}"
        );
    }
}

#[test]
fn manifest_limit_is_in_bytes_and_invalid_text_never_leaks() {
    let (_temp, root, workspace, id) = fixture();
    fs::write(root.join("main.js"), "ok").unwrap();
    let path = root.join("package.json");
    let raw = r#"{"name":"読","main":"main.js","module":"main.js","exports":"./main.js"}"#;
    let full = format!("{raw}{}", " ".repeat(65536 - raw.len()));
    fs::write(&path, &full).unwrap();
    let exact = snapshot(&workspace, &id);
    for field in ["packageMain", "packageModule", "packageExport"] {
        assert_eq!(exact[field], "main.js");
    }
    for bytes in [format!("{full} ").into_bytes(), vec![0xff], vec![0]] {
        fs::write(&path, bytes).unwrap();
        let result = snapshot(&workspace, &id);
        for field in ["packageMain", "packageModule", "packageExport"] {
            assert!(result.get(field).is_none());
        }
        assert_eq!(result["skipped"], 1);
    }
}

#[test]
fn both_paths_must_remain_eligible() {
    let (_temp, root, workspace, id) = fixture();
    fs::write(root.join("package.json"), r#"{"main":"main.js"}"#).unwrap();
    fs::write(root.join("main.js"), "ok").unwrap();
    for rule in [".gitignore", ".glimpseignore"] {
        for path in ["package.json", "main.js"] {
            fs::write(root.join(rule), path).unwrap();
            assert!(snapshot(&workspace, &id).get("packageMain").is_none());
        }
        fs::write(root.join(rule), "").unwrap();
    }
    assert_eq!(snapshot(&workspace, &id)["packageMain"], "main.js");
}

#[cfg(unix)]
#[test]
fn linked_manifest_or_destination_never_supplies_a_hint() {
    use std::os::unix::fs::symlink;
    for linked in ["package.json", "main.js"] {
        let (temp, root, workspace, id) = fixture();
        for name in ["package.json", "main.js"] {
            let data = if name == "package.json" {
                r#"{"main":"main.js","module":"main.js","exports":"./main.js"}"#
            } else {
                "ok"
            };
            if name == linked {
                let outside = temp.path().join(name);
                fs::write(&outside, data).unwrap();
                symlink(outside, root.join(name)).unwrap();
            } else {
                fs::write(root.join(name), data).unwrap();
            }
        }
        let result = snapshot(&workspace, &id);
        for field in ["packageMain", "packageModule", "packageExport"] {
            assert!(result.get(field).is_none());
        }
    }
}

#[test]
fn scan_membership_live_exclusions_and_cancellation_are_required() {
    let (_temp, root, workspace, id) = fixture();
    let grant = workspace.current(&id).unwrap();
    fs::write(root.join("package.json"), r#"{"main":"main.js"}"#).unwrap();
    let scan = scan::candidates(grant, || Ok(())).unwrap();
    fs::write(root.join("main.js"), "ok").unwrap();
    let result = from_scan(grant, scan, || Ok(())).unwrap();
    assert!(json!(result).get("packageMain").is_none());

    let scan = scan::candidates(grant, || Ok(())).unwrap();
    fs::write(root.join(".glimpseignore"), "main.js").unwrap();
    let result = from_scan(grant, scan, || Ok(())).unwrap();
    assert!(json!(result).get("packageMain").is_none());

    let scan = scan::candidates(grant, || Ok(())).unwrap();
    assert!(from_scan(grant, scan, || Err(denied())).is_err());
}

mod entries;
