use super::valid_evidence;
use serde_json::{Value, json};

fn fixture() -> (String, Value) {
    let data: Value =
        serde_json::from_str(include_str!("../../../tests/fixtures/selection.json")).unwrap();
    (
        data["source"].as_str().unwrap().into(),
        data["answer"].clone(),
    )
}

fn valid(answer: &Value, source: &str) -> bool {
    valid_evidence(&answer.to_string(), source, 20)
}

#[test]
fn accepts_fixture_and_checks_original_target_bounds_and_size() {
    let (source, answer) = fixture();
    assert!(valid(&answer, &source));
    let raw = answer.to_string();
    assert!(!valid_evidence(&raw, &source, 19));
    assert!(!valid(&answer, &source[1..]));
    let full = format!("{raw}{}", " ".repeat(8192 - raw.encode_utf16().count()));
    assert!(valid_evidence(&full, &source, 20));
    assert!(!valid_evidence(&(full + " "), &source, 20));
    let duplicate = raw.replacen(r#""text":"#, r#""t\u0065xt":"fixture","text":"#, 1);
    assert!(!valid_evidence(&duplicate, &source, 20));
}

#[test]
fn requires_exact_objects_and_bounded_insight_arrays() {
    let (source, answer) = fixture();
    for path in ["", "/behavior", "/strengths/0", "/tradeoffs/0"] {
        let fields = answer.pointer(path).unwrap().as_object().unwrap();
        for key in fields.keys() {
            let mut bad = answer.clone();
            let object = bad.pointer_mut(path).unwrap().as_object_mut().unwrap();
            object.remove(key);
            assert!(!valid(&bad, &source));
            bad.pointer_mut(path).unwrap()["extra"] = fields[key].clone();
            assert!(!valid(&bad, &source));
        }
        let mut extra = answer.clone();
        extra.pointer_mut(path).unwrap()["extra"] = json!(0);
        assert!(!valid(&extra, &source));
    }
    for key in ["strengths", "tradeoffs"] {
        let mut value = answer.clone();
        value[key] = Value::Null;
        assert!(!valid(&value, &source));
        value[key] = json!([]);
        for n in 0..=4 {
            assert_eq!(valid(&value, &source), n <= 3);
            value[key]
                .as_array_mut()
                .unwrap()
                .push(json!({"text":format!("fixture {n}"),"from":20,"to":21}));
        }
    }
    for (key, invalid) in [
        ("behavior", json!(["fixture", 20, 21])),
        ("requestId", json!(" ")),
        ("revision", json!(1u64 << 53)),
        ("from", json!(-1)),
        ("to", json!("92")),
    ] {
        let mut value = answer.clone();
        value[key] = invalid;
        assert!(!valid(&value, &source));
    }
}

fn single(source: &str) -> Value {
    let (_, mut answer) = fixture();
    let end = 20 + source.encode_utf16().count();
    answer["to"] = json!(end);
    answer["behavior"] = json!({"text":"fixture","from":20,"to":end});
    answer["strengths"] = json!([]);
    answer["tradeoffs"] = json!([]);
    answer
}

#[test]
fn requires_ordered_absolute_ranges_with_intact_surrogates() {
    let source = "a🌱b";
    let mut answer = single(source);
    for (from, to) in [(19, 21), (20, 25), (20, 20), (23, 21), (20, 22), (22, 24)] {
        answer["behavior"] = json!({"text":"fixture","from":from,"to":to});
        assert!(!valid(&answer, source));
    }
    answer["behavior"] = json!({"text":"fixture","from":21,"to":23});
    assert!(valid(&answer, source));
    for invalid in [
        json!(21.5),
        json!(-1),
        json!("21"),
        json!(u64::MAX),
        Value::Null,
    ] {
        answer["behavior"]["from"] = invalid;
        assert!(!valid(&answer, source));
    }
}

#[test]
fn requires_visible_spans_and_prose_without_stripping_joiners() {
    for hidden in [
        " \n\t",
        "{}()[],;",
        "\u{200b}}\u{200b}",
        "\u{0007}\u{ad}\u{fe0f}\u{034f}\u{3164}",
    ] {
        assert!(!valid(&single(hidden), hidden));
        let mut answer = single("x");
        answer["behavior"]["text"] = json!(hidden);
        assert!(!valid(&answer, "x"));
    }
    for visible in ["数量", "+=", "👩‍💻", "\n};\u{200b}茶"] {
        let mut answer = single(visible);
        answer["behavior"]["text"] = json!("数量 👩‍💻");
        assert!(valid(&answer, visible));
    }
}

#[test]
fn every_claim_requires_a_non_ignorable_unicode_letter_or_number() {
    let (source, mut answer) = fixture();
    for path in ["/behavior/text", "/strengths/0/text", "/tradeoffs/0/text"] {
        for text in [
            "...",
            "??",
            "—",
            "±",
            "+=",
            "👩‍💻",
            "\u{3164}!",
            "\u{115f}…",
            "\u{200b}",
            "\u{301}",
        ] {
            *answer.pointer_mut(path).unwrap() = json!(text);
            assert!(!valid(&answer, &source), "{path} {text:?}");
        }
        for text in ["茶", "مرحبا", "Δ", "한글", "𐐀", "३", "Ⅷ", "²", "👩‍💻 + x"]
        {
            *answer.pointer_mut(path).unwrap() = json!(text);
            assert!(valid(&answer, &source), "{path} {text:?}");
        }
        answer = fixture().1;
    }
}

#[test]
fn limits_raw_prose_and_rejects_controls_and_normalized_repetition() {
    let (source, mut answer) = fixture();
    let exact = "𐐀".repeat(120);
    answer["behavior"]["text"] = json!(exact);
    assert!(valid(&answer, &source));
    answer["behavior"]["text"] = json!(exact + " ");
    assert!(!valid(&answer, &source));
    for c in [
        '\n', '\t', '\0', '\u{202e}', '\u{2066}', '\u{2028}', '\u{2029}',
    ] {
        answer["behavior"]["text"] = json!(format!("fixture{c}"));
        assert!(!valid(&answer, &source));
    }
    answer["behavior"]["text"] = json!("One fixture.");
    answer["tradeoffs"][0]["text"] = json!(" One\u{feff}  fixture . ");
    assert!(!valid(&answer, &source));
}
