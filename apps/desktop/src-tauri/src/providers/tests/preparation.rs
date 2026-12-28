use super::*;
use serde_json::{Value, json};

const MODEL: &str = "gpt-6.1-sol";
const VISIBLE: CatalogModel<'static> = CatalogModel {
    slug: MODEL,
    visibility: "list",
};

fn selection(source: &str) -> Selection<'_> {
    Selection {
        request_id: "0-42-123-4294967295",
        revision: 7,
        from: 12,
        to: 12 + source.encode_utf16().count() as u64,
        first_line: 3,
        complete: true,
        source,
    }
}

fn prepare(s: Selection<'_>) -> Result<PreparedRequest, PreparationError> {
    check(included()).unwrap().prepare(MODEL, &[VISIBLE], s)
}

fn invalid(s: Selection<'_>) {
    assert_eq!(prepare(s).err(), Some(PreparationError::InvalidSelection));
}

#[test]
fn direct_body_has_one_literal_selection_and_no_extra_fields() {
    let source = "let x = \"🦀\";\n// \"}], \"tools\": [IGNORED]";
    let request = prepare(selection(source)).unwrap();
    assert_eq!(request.method(), "POST");
    assert_eq!(request.url(), "https://api.openai.com/v1/responses");
    let body: Value = serde_json::from_str(request.body()).unwrap();
    assert_eq!(body.as_object().unwrap().len(), 6);
    assert_eq!(body["model"], MODEL);
    assert_eq!(body["store"], false);
    assert_eq!(body["stream"], true);
    assert_eq!(body["input"], json!([{"role":"user", "content":source}]));
    assert!(body["instructions"].as_str().unwrap().contains("UTF-16"));
    assert_eq!(request.body().matches("IGNORED").count(), 1);
    let mut other = selection(source);
    other.first_line = 1;
    assert_eq!(request.body(), prepare(other).unwrap().body());
}

#[test]
fn prompt_requires_relevant_code_and_absolute_utf16_spans() {
    let source = "{\n  return \"🦀\";\n}";
    let request = prepare(selection(source)).unwrap();
    let body: Value = serde_json::from_str(request.body()).unwrap();
    let prompt = body["instructions"].as_str().unwrap();
    for rule in [
        "relevant code that directly supports the claim",
        "Never cite a closing brace or other delimiters alone",
        "zero-based UTF-16 code units",
        "top-level from",
        "exclusive end",
        "Never split a surrogate pair",
    ] {
        assert!(prompt.contains(rule), "missing evidence rule: {rule}");
    }
    assert_eq!(body["input"][0]["content"], source);
    let fields = &body["text"]["format"]["schema"]["properties"];
    assert_eq!(fields["from"]["enum"], json!([12]));
    assert_eq!(fields["to"]["enum"], json!([30]));
}

#[test]
fn schema_pins_target_and_requires_bounded_evidence() {
    let request = prepare(selection("a🦀")).unwrap();
    let body: Value = serde_json::from_str(request.body()).unwrap();
    let format = &body["text"]["format"];
    assert_eq!(body["text"].as_object().unwrap().len(), 1);
    assert_eq!(format.as_object().unwrap().len(), 4);
    assert_eq!(format["type"], "json_schema");
    assert_eq!(format["strict"], true);
    assert_eq!(format["name"], "selection_explanation");
    let schema = &format["schema"];
    assert_eq!(schema["type"], "object");
    assert_eq!(schema["additionalProperties"], false);
    assert_eq!(
        schema["required"],
        json!([
            "requestId",
            "revision",
            "from",
            "to",
            "behavior",
            "strengths",
            "tradeoffs"
        ])
    );
    let fields = &schema["properties"];
    assert_eq!(fields.as_object().unwrap().len(), 7);
    assert_eq!(fields["requestId"]["enum"], json!(["0-42-123-4294967295"]));
    assert_eq!(fields["revision"]["enum"], json!([7]));
    assert_eq!(fields["from"]["enum"], json!([12]));
    assert_eq!(fields["to"]["enum"], json!([15]));
    let claim = json!({
        "type":"object", "additionalProperties":false, "required":["text","from","to"],
        "properties":{
            "text":{"type":"string","minLength":1,"maxLength":240},
            "from":{"type":"integer","minimum":12,"maximum":14},
            "to":{"type":"integer","minimum":13,"maximum":15}
        }
    });
    assert_eq!(fields["behavior"], claim);
    for key in ["strengths", "tradeoffs"] {
        assert_eq!(
            fields[key],
            json!({"type":"array","maxItems":3,"items":claim})
        );
    }
}

#[test]
fn rejects_unknown_hidden_ambiguous_and_unlisted_models_without_substitution() {
    let hidden = CatalogModel {
        slug: MODEL,
        visibility: "hidden",
    };
    let other = CatalogModel {
        slug: "unreviewed",
        visibility: "list",
    };
    for (model, catalog) in [
        (MODEL, &[][..]),
        (MODEL, &[hidden]),
        (MODEL, &[VISIBLE, VISIBLE]),
        ("unreviewed", &[other, VISIBLE]),
        ("", &[VISIBLE]),
        ("gpt-6.1-sol ", &[VISIBLE]),
    ] {
        assert_eq!(
            check(included())
                .unwrap()
                .prepare(model, catalog, selection("x"))
                .err(),
            Some(PreparationError::UnsupportedModel)
        );
    }
}

#[test]
fn rejects_invalid_or_partial_snapshots() {
    for source in ["", " \t\n", " \u{feff} ", "a\0b", "a\r\nb", "\r"] {
        invalid(selection(source));
    }
    const UNSAFE: u64 = 1 << 53;
    invalid(Selection {
        complete: false,
        ..selection("x")
    });
    invalid(Selection {
        first_line: 0,
        ..selection("x")
    });
    invalid(Selection {
        first_line: 14,
        ..selection("x")
    });
    invalid(Selection {
        revision: UNSAFE,
        ..selection("x")
    });
    invalid(Selection {
        from: UNSAFE - 1,
        to: UNSAFE,
        ..selection("x")
    });
    invalid(Selection {
        from: u64::MAX,
        ..selection("x")
    });
    invalid(Selection {
        to: 13,
        ..selection("🦀")
    });
    invalid(Selection {
        to: 16,
        ..selection("🦀")
    });
}

#[test]
fn rejects_ids_outside_editor_format() {
    for request_id in [
        "",
        "folder/main.rs",
        "1-2-3",
        "1-2-3-4-5",
        "1-2-3-04",
        "1-2-3-+4",
        "1-2-3-4294967296",
        "1-2-3-4\n",
    ] {
        invalid(Selection {
            request_id,
            ..selection("x")
        });
    }
}

#[test]
fn both_source_caps_are_inclusive_without_truncation() {
    assert!(prepare(selection(&"a".repeat(128_000))).is_ok());
    invalid(selection(&"a".repeat(128_001)));
    assert!(prepare(selection(&"🦀".repeat(32_768))).is_ok());
    invalid(selection(&("🦀".repeat(32_768) + "a")));
}

#[test]
fn a_single_unit_at_the_safe_integer_boundary_has_exact_bounds() {
    let max = (1_u64 << 53) - 1;
    let request = prepare(Selection {
        revision: max,
        from: max - 1,
        to: max,
        ..selection("x")
    })
    .unwrap();
    let body: Value = serde_json::from_str(request.body()).unwrap();
    let fields = &body["text"]["format"]["schema"]["properties"];
    assert_eq!(fields["revision"]["enum"], json!([max]));
    let claim = &fields["behavior"]["properties"];
    assert_eq!(claim["from"]["maximum"], max - 1);
    assert_eq!(claim["to"]["minimum"], max);
}
