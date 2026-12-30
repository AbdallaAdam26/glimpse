use super::*;

mod billing;

const TEXT: &str = r#"{"requestId":"1-2-3-4","revision":1,"from":0,"to":4,"behavior":{"text":"Reads 茶 🦀","from":0,"to":4},"strengths":[],"tradeoffs":[]}"#;

fn envelope() -> Value {
    json!({
        "id":"msg_test", "type":"message", "role":"assistant", "model":"qwen3.8-flash",
        "stop_reason":"end_turn", "stop_sequence":null, "stop_details":null,
        "content":[{"type":"text","text":TEXT,"citations":null}],
        "usage":{
            "input_tokens":100, "output_tokens":60, "cost":0,
            "opencode":{"billing_source":"go","allowance":0.002,"list_cost":0.004}
        }
    })
}

fn decode(value: &Value) -> Result<String, MessageError> {
    parse_message(200, value.to_string().as_bytes())
}

#[test]
fn returns_only_one_complete_candidate() {
    assert_eq!(decode(&envelope()).unwrap(), TEXT);
    let mut input = envelope();
    input.as_object_mut().unwrap().remove("stop_details");
    input["content"][0]
        .as_object_mut()
        .unwrap()
        .remove("citations");
    assert_eq!(decode(&input).unwrap(), TEXT);
}

#[test]
fn requires_exact_message_and_model() {
    let input = envelope().to_string();
    for status in [201, 206, 400, 401, 403, 429, 500] {
        assert_eq!(
            parse_message(status, input.as_bytes()),
            Err(MessageError::HttpStatus)
        );
    }
    for key in [
        "type",
        "role",
        "model",
        "id",
        "content",
        "stop_reason",
        "stop_sequence",
        "usage",
    ] {
        let mut input = envelope();
        input.as_object_mut().unwrap().remove(key);
        assert!(decode(&input).is_err(), "{key}");
    }
    for (key, value) in [
        ("type", "error"),
        ("role", "user"),
        ("id", ""),
        ("model", "opencode-go/qwen3.8-flash"),
        ("model", "qwen3.8-max"),
        ("stop_sequence", "stop"),
        ("stop_details", "refusal"),
        ("error", "failure"),
        ("tool_calls", "hidden"),
    ] {
        let mut input = envelope();
        input[key] = json!(value);
        assert!(decode(&input).is_err(), "{key}");
    }
}

#[test]
fn rejects_partial_refused_and_tool_turns() {
    for reason in [
        "max_tokens",
        "stop_sequence",
        "tool_use",
        "pause_turn",
        "refusal",
        "model_context_window_exceeded",
        "unknown",
    ] {
        let mut input = envelope();
        input["stop_reason"] = json!(reason);
        assert_eq!(decode(&input), Err(MessageError::Incomplete));
    }
    for extra in ["tool_use", "server_tool_use", "thinking", "text", "refusal"] {
        let mut input = envelope();
        let block = json!({"type":extra,"text":TEXT});
        input["content"].as_array_mut().unwrap().push(block.clone());
        assert!(decode(&input).is_err());
        if extra != "text" {
            input["content"] = json!([block]);
            assert!(decode(&input).is_err());
        }
    }
    let mut input = envelope();
    input["content"] = json!([]);
    assert!(decode(&input).is_err());
}

#[test]
fn rejects_malformed_ambiguous_and_streamed_data() {
    let wire = envelope().to_string();
    let duplicate = wire.replacen("\"role\":", "\"role\":\"user\",\"role\":", 1);
    for bytes in [
        b"\xff".as_slice(),
        b"data: {}\n\n",
        duplicate.as_bytes(),
        &wire.as_bytes()[..wire.len() - 1],
        (wire.clone() + &wire).as_bytes(),
    ] {
        assert!(parse_message(200, bytes).is_err());
    }
    for text in [
        "",
        "{}",
        "[]",
        "null",
        "{\"x\":1}{}",
        "{\"x\":1",
        "{\"x\":1,\"x\":2}",
        r#"{"a":[{"x":1,"\u0078":2}]}"#,
        "answer",
    ] {
        let mut input = envelope();
        input["content"][0]["text"] = json!(text);
        assert_eq!(decode(&input), Err(MessageError::InvalidCandidate));
    }
}

#[test]
fn bounds_raw_bytes_and_decoded_utf16_units() {
    let mut wire = envelope().to_string().into_bytes();
    wire.resize(64 * 1024, b' ');
    assert_eq!(parse_message(200, &wire).unwrap(), TEXT);
    wire.push(b' ');
    assert_eq!(parse_message(200, &wire), Err(MessageError::TooLarge));
    let exact = format!(r#"{{"x":"{}"}}"#, "🦀".repeat(4092));
    assert_eq!(exact.encode_utf16().count(), 8192);
    let mut input = envelope();
    input["content"][0]["text"] = json!(exact);
    assert_eq!(decode(&input).unwrap(), exact);
    input["content"][0]["text"] = json!(exact + " ");
    assert_eq!(decode(&input), Err(MessageError::TooLarge));
}

#[test]
fn one_native_thinking_prefix_is_discarded_before_text() {
    let mut input = envelope();
    let text = input["content"][0].clone();
    let prefix = json!({"type":"thinking","signature":"fixture","thinking":"fixture"});
    input["content"] = json!([prefix, text]);
    assert_eq!(decode(&input).unwrap(), TEXT);
    input["content"][0]["thinking"] = json!("");
    assert_eq!(decode(&input).unwrap(), TEXT);
    for bad in [
        json!([text, prefix]),
        json!([prefix, prefix, text]),
        json!([{"type":"tool_use","signature":"fixture","thinking":"fixture"},text]),
        json!([{"type":"thinking","signature":"","thinking":""},text]),
        json!([{"type":"thinking","signature":"fixture","thinking":"","input":{}},text]),
    ] {
        input["content"] = bad;
        assert!(decode(&input).is_err());
    }
}
