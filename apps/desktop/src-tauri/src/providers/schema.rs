use super::Selection;
use serde_json::{Value, json};

pub(super) fn explanation(s: &Selection<'_>) -> Value {
    let claim = json!({
        "type": "object",
        "additionalProperties": false,
        "required": ["text", "from", "to"],
        "properties": {
            "text": {"type": "string", "minLength": 1, "maxLength": 240},
            "from": {"type": "integer", "minimum": s.from, "maximum": s.to - 1},
            "to": {"type": "integer", "minimum": s.from + 1, "maximum": s.to}
        }
    });
    let insights = json!({"type": "array", "maxItems": 3, "items": claim});
    json!({
        "type": "object",
        "additionalProperties": false,
        "required": ["requestId", "revision", "from", "to", "behavior", "strengths", "tradeoffs"],
        "properties": {
            "requestId": {"type": "string", "enum": [s.request_id]},
            "revision": {"type": "integer", "enum": [s.revision]},
            "from": {"type": "integer", "enum": [s.from]},
            "to": {"type": "integer", "enum": [s.to]},
            "behavior": claim,
            "strengths": insights,
            "tradeoffs": insights
        }
    })
}
