use super::*;

#[test]
fn returns_exact_entries_for_both_literal_export_forms_without_manifest_data() {
    let (_temp, root, workspace, id) = fixture();
    fs::create_dir(root.join("src")).unwrap();
    for path in ["main.js", "src/読.mjs", "src/root.ts"] {
        fs::write(root.join(path), "never returned").unwrap();
    }
    for module in ["src/読.mjs", "./src/読.mjs"] {
        for exports in [
            json!("./src/root.ts"),
            json!({".":"./src/root.ts","./other":"./main.js"}),
        ] {
            let manifest =
                json!({"main":"main.js","module":module,"exports":exports,"other":"ignored"});
            fs::write(root.join("package.json"), manifest.to_string()).unwrap();
            assert_eq!(
                snapshot(&workspace, &id),
                json!({
                    "paths":["main.js","package.json","src/root.ts","src/読.mjs"],
                    "packageMain":"main.js","packageModule":"src/読.mjs","packageExport":"src/root.ts",
                    "readme":null,"skipped":0,"truncated":false
                })
            );
        }
    }
}

#[test]
fn malformed_and_duplicate_fields_do_not_mask_independent_hints() {
    let (_temp, root, workspace, id) = fixture();
    fs::write(root.join("a.js"), "ok").unwrap();
    for (bad, valid, omitted) in [
        (
            r#""main":"a.js","main":"a.js""#,
            r#""module":"a.js","exports":"./a.js""#,
            "packageMain",
        ),
        (
            r#""module":"a.js","mod\u0075le":"a.js""#,
            r#""main":"a.js","exports":"./a.js""#,
            "packageModule",
        ),
        (
            r#""module":["a.js"]"#,
            r#""main":"a.js","exports":"./a.js""#,
            "packageModule",
        ),
        (
            r#""exports":"./a.js","exports":"./a.js""#,
            r#""main":"a.js","module":"a.js""#,
            "packageExport",
        ),
        (
            r#""exports":{".":"./a.js","\u002e":"./a.js"}"#,
            r#""main":"a.js","module":"a.js""#,
            "packageExport",
        ),
    ] {
        fs::write(root.join("package.json"), format!("{{{bad},{valid}}}")).unwrap();
        let result = snapshot(&workspace, &id);
        for key in ["packageMain", "packageModule", "packageExport"] {
            if key == omitted {
                assert!(result.get(key).is_none(), "{bad}");
            } else {
                assert_eq!(result[key], "a.js", "{bad}");
            }
        }
    }
}

#[test]
fn never_resolves_extensions_conditions_or_nonliteral_root_exports() {
    let (_temp, root, workspace, id) = fixture();
    fs::write(root.join("a.js"), "ok").unwrap();
    for exports in [
        json!("a.js"),
        json!({"." : "a.js"}),
        json!("./a"),
        json!("././a.js"),
        json!("./../a.js"),
        json!("./A.js"),
        json!("./src/../a.js"),
        json!(["./a.js"]),
        json!({"./a":"./a.js"}),
        json!({"default":"./a.js"}),
        json!({".":{"import":"./a.js"}}),
        json!({".":"./a.js","default":"./a.js"}),
    ] {
        let manifest = json!({"module":"./a","exports":exports});
        fs::write(root.join("package.json"), manifest.to_string()).unwrap();
        let result = snapshot(&workspace, &id);
        assert!(result.get("packageModule").is_none());
        assert!(result.get("packageExport").is_none(), "{exports}");
    }
}

#[test]
fn module_and_export_require_scan_membership_and_current_eligibility() {
    let (_temp, root, workspace, id) = fixture();
    let grant = workspace.current(&id).unwrap();
    let manifest = r#"{"module":"a.js","exports":"./b.js"}"#;
    fs::write(root.join("package.json"), manifest).unwrap();
    let before = scan::candidates(grant, || Ok(())).unwrap();
    fs::write(root.join("a.js"), "ok").unwrap();
    fs::write(root.join("b.js"), "ok").unwrap();
    let result = json!(from_scan(grant, before, || Ok(())).unwrap());
    assert!(result.get("packageModule").is_none());
    assert!(result.get("packageExport").is_none());
    let scanned = scan::candidates(grant, || Ok(())).unwrap();
    fs::write(root.join(".glimpseignore"), "a.js").unwrap();
    fs::rename(root.join("b.js"), root.join("moved.js")).unwrap();
    let result = json!(from_scan(grant, scanned, || Ok(())).unwrap());
    assert!(result.get("packageModule").is_none());
    assert!(result.get("packageExport").is_none());
}
