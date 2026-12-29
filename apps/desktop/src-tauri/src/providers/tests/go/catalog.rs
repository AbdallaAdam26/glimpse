use super::*;

fn list() -> Value {
    json!({"object":"list","data":[{
        "id":"qwen3.8-flash","object":"model","created":1,"owned_by":"opencode",
        "name":"Qwen3.8 Flash","type":"chat",
        "api":{"messages":{
            "base_url":"https://opencode.ai/inference/go/anthropic/v1",
            "sdk":{"aisdk":"@ai-sdk/anthropic"}
        }},
        "go":{"monthly_usage":1,"training":false,"zdr":true,"limited_regions":false}
    }]})
}

fn parse(id: &SessionId, value: &Value) -> Option<BoundCatalog> {
    id.parse_catalog(200, value.to_string().as_bytes(), NOW)
}

#[test]
fn only_one_exact_native_go_entry_can_match() {
    let mut session = Session::default();
    let id = session.begin();
    let mut multiple = list();
    let mut other = multiple["data"][0].clone();
    other["id"] = json!("fixture");
    other["name"] = json!("Fixture");
    other["go"]["training"] = json!(true);
    other["go"]["limited_regions"] = json!(true);
    other["go"]["zdr"] = json!(false);
    multiple["data"].as_array_mut().unwrap().insert(0, other);
    assert!(parse(&id, &multiple).is_some());
    multiple["data"][0]["name"] = json!("Qwen3.8 Flash");
    assert!(parse(&id, &multiple).is_none());
    for (path, replacement) in [
        ("/object", json!("model")),
        ("/data", json!([])),
        ("/data/0", Value::Null),
        ("/data/0/id", json!("qwen3.8-flash-latest")),
        ("/data/0/id", json!("Qwen3.8-flash")),
        ("/data/0/id", json!(" qwen3.8-flash")),
        ("/data/0/object", json!("list")),
        ("/data/0/created", json!("1")),
        ("/data/0/owned_by", json!("fixture")),
        ("/data/0/name", json!("Changed")),
        ("/data/0/type", json!("embedding")),
        (
            "/data/0/api/messages/base_url",
            json!("https://example.invalid"),
        ),
        ("/data/0/api/messages/sdk/aisdk", json!("fixture")),
        ("/data/0/go", json!({})),
    ] {
        let mut value = list();
        *value.pointer_mut(path).unwrap() = replacement;
        assert!(parse(&id, &value).is_none(), "{path}");
    }
    let mut changed = list();
    changed["data"][0]["api"]["responses"] = json!({});
    assert!(parse(&id, &changed).is_none());
    let mut missing = list();
    missing["data"][0].as_object_mut().unwrap().remove("id");
    assert!(parse(&id, &missing).is_none());
}

#[test]
fn same_session_refresh_rejects_changes_to_target_privacy_flags() {
    let mut session = Session::default();
    let id = session.begin();
    let original = parse(&id, &list()).unwrap();
    assert!(session.catalog_current(&id, &original, NOW + 1));
    for (flag, rejected) in [
        ("training", true),
        ("limited_regions", true),
        ("zdr", false),
    ] {
        let mut changed = list();
        changed["data"][0]["go"][flag] = json!(rejected);
        let bytes = serde_json::to_vec(&changed).unwrap();
        assert!(id.parse_catalog(200, &bytes, NOW + 1).is_none(), "{flag}");
    }
}

#[test]
fn target_privacy_flags_must_be_present_and_boolean() {
    let mut session = Session::default();
    let id = session.begin();
    for flag in ["training", "limited_regions", "zdr"] {
        let mut value = list();
        let flags = value["data"][0]["go"].as_object_mut().unwrap();
        let expected = flags.remove(flag).unwrap();
        assert!(parse(&id, &value).is_none(), "{flag}");
        for malformed in [Value::Null, json!(expected.to_string()), json!(0), json!(1)] {
            value["data"][0]["go"][flag] = malformed;
            assert!(parse(&id, &value).is_none(), "{flag}");
        }
    }
}

#[test]
fn rejects_duplicates_errors_and_truncated_or_oversized_catalogs() {
    let mut session = Session::default();
    let id = session.begin();
    let text = list().to_string();
    let duplicate = text.replace("\"id\":", "\"id\":\"fixture\",\"id\":");
    for status in [201, 401, 403, 500] {
        assert!(id.parse_catalog(status, text.as_bytes(), NOW).is_none());
    }
    for bytes in [duplicate.as_bytes(), &text.as_bytes()[1..], &[0xff]] {
        assert!(id.parse_catalog(200, bytes, NOW).is_none());
    }
    assert!(id.parse_catalog(200, text.as_bytes(), 0).is_none());
    let mut bytes = text.into_bytes();
    bytes.resize(256 * 1024, b' ');
    assert!(id.parse_catalog(200, &bytes, NOW).is_some());
    bytes.push(b' ');
    assert!(id.parse_catalog(200, &bytes, NOW).is_none());
    let mut value = list();
    let model = value["data"][0].clone();
    value["data"].as_array_mut().unwrap().push(model.clone());
    assert!(parse(&id, &value).is_none());
    value = list();
    for i in 1..=128 {
        let mut other = model.clone();
        other["id"] = json!(format!("fixture-{i}"));
        other["name"] = json!(format!("Fixture {i}"));
        value["data"].as_array_mut().unwrap().push(other);
    }
    assert!(parse(&id, &value).is_none());
    value["data"].as_array_mut().unwrap().pop();
    assert!(parse(&id, &value).is_some());
}

#[test]
fn catalog_requires_the_original_active_generation_and_fresh_observation() {
    let mut session = Session::default();
    let mut other = Session::default();
    let first = session.begin();
    let catalog = parse(&first, &list()).unwrap();
    assert!(session.catalog_current(&first, &catalog, NOW));
    assert!(session.catalog_current(&first, &catalog, NOW + 59_999));
    assert!(!session.catalog_current(&first, &catalog, NOW + 60_000));
    assert!(!session.catalog_current(&first, &catalog, NOW - 1));
    let second = other.begin();
    assert!(!other.catalog_current(&second, &catalog, NOW));
    let next = session.begin();
    assert!(!session.catalog_current(&next, &catalog, NOW));
    assert!(parse(&first, &list()).is_none());
    let replacement = parse(&next, &list()).unwrap();
    assert!(!session.catalog_current(&first, &replacement, NOW));
    session.revoke();
    assert!(!session.catalog_current(&next, &replacement, NOW));
    assert!(parse(&next, &list()).is_none());
}

#[test]
fn unrelated_models_need_no_target_owner_or_optional_go_metadata() {
    let mut session = Session::default();
    let id = session.begin();
    let mut catalog = list();
    catalog["data"].as_array_mut().unwrap().push(json!({
        "id":"fixture","object":"model","name":"fixture","created":1,"owned_by":"other"
    }));
    assert!(parse(&id, &catalog).is_some());
    catalog["data"][1]["id"] = json!("QWEN3.8-FLASH");
    assert!(parse(&id, &catalog).is_none());
    catalog["data"][1]["id"] = json!("fixture");
    catalog["data"][0].as_object_mut().unwrap().remove("go");
    assert!(parse(&id, &catalog).is_none());
}
