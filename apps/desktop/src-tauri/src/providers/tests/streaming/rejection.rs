use super::*;

fn reject(change: impl FnOnce(&mut Vec<Value>)) {
    let mut input = events(ANSWER);
    change(&mut input);
    reject_wire(&wire(&input));
}

fn reject_wire(input: &str) {
    let mut stream = ResponseStream::default();
    assert_eq!(
        stream.push(input.as_bytes()),
        Err(StreamError::InvalidEvent)
    );
    assert_eq!(
        stream.push(wire(&events(ANSWER)).as_bytes()),
        Err(StreamError::InvalidEvent)
    );
    assert_eq!(stream.finish(), Err(StreamError::InvalidEvent));
}

#[test]
fn rejects_duplicate_keys_including_unrecognized_event_metadata() {
    let input = wire(&events(ANSWER));
    for fields in [
        r#""extra":1,"extra":1,"#,
        r#""extra":[{"key":1,"k\u0065y":2}],"#,
    ] {
        reject_wire(&input.replacen('{', &format!("{{{fields}"), 1));
    }
}

#[test]
fn rejects_duplicate_keys_in_assembled_claims_and_targets() {
    for text in [
        r#"{"revision":1,"revision":1}"#,
        r#"{"behavior":{"from":0,"from":1}}"#,
        r#"{"strengths":[{"text":"one","t\u0065xt":"two"}]}"#,
        r#"{"tradeoffs":[{"茶":1,"\u8336":1}]}"#,
        "{}",
    ] {
        let mut stream = ResponseStream::default();
        stream.push(wire(&events(text)).as_bytes()).unwrap();
        assert_eq!(stream.finish(), Err(StreamError::InvalidCandidate));
    }
}

#[test]
fn preserves_escaped_keys_and_repeated_names_in_distinct_objects() {
    let text = ANSWER.replace(
        r#""strengths":[]"#,
        r#""strengths":[{"t\u0065xt":"Tea","from":0,"to":1}]"#,
    );
    let input = wire(&events(&text)).replacen('{', r#"{"extra":[{"key":1},{"key":2}],"#, 1);
    assert_eq!(parse(input.as_bytes()).unwrap(), text);
}

#[test]
fn requires_exact_model_on_every_response_snapshot() {
    for index in [0, 1, 9] {
        reject(|e| {
            e[index]["response"]
                .as_object_mut()
                .unwrap()
                .remove("model");
        });
        for model in [
            Value::Null,
            json!(1),
            json!(""),
            json!("unknown"),
            json!("gpt-6.1-sol-latest"),
            json!("GPT-6.1-SOL"),
        ] {
            reject(|e| e[index]["response"]["model"] = model);
        }
    }
    reject(|e| {
        for index in [0, 1, 9] {
            e[index]["response"]["model"] = json!("unknown");
        }
    });
}

#[test]
fn positional_snapshot_cannot_substitute_for_a_named_model_field() {
    reject(|e| {
        e[0]["response"] = json!([
            "resp_test",
            "response",
            "gpt-6.1-sol",
            "in_progress",
            null,
            null,
            []
        ]);
    });
}

#[test]
fn rejects_duplicate_model_fields_even_when_identical() {
    let input = events(ANSWER);
    let field = r#""model":"gpt-6.1-sol""#;
    for index in [0, 1, 9] {
        let event = input[index].to_string();
        for extra in [field, r#""mod\u0065l":"unknown""#] {
            let duplicate = event.replace(field, &format!("{field},{extra}"));
            reject_wire(&wire(&input).replacen(&event, &duplicate, 1));
        }
    }
}

#[test]
fn rejects_cross_response_message_and_part_mixing() {
    for index in [1, 9] {
        reject(|e| e[index]["response"]["id"] = json!("resp_other"));
    }
    reject(|e| e[0]["response"]["id"] = json!(""));
    reject(|e| e[4]["response_id"] = json!("resp_other"));
    reject(|e| e[4]["item_id"] = json!("msg_other"));
    reject(|e| e[8]["item"]["id"] = json!("msg_other"));
    reject(|e| e[9]["response"]["output"][0]["id"] = json!("msg_other"));
    reject(|e| e[6]["content_index"] = json!(1));
    reject(|e| e[2]["output_index"] = json!(1));
}

#[test]
fn errors_refusals_and_unknown_events_never_release_text() {
    for kind in [
        "response.failed",
        "response.incomplete",
        "error",
        "response.refusal.delta",
        "response.refusal.done",
        "response.function_call_arguments.delta",
        "response.unknown",
    ] {
        reject(|e| e[9]["type"] = json!(kind));
        reject(|e| e.push(json!({"sequence_number":10,"type":kind})));
    }
    reject(|e| e[9]["response"]["status"] = json!("incomplete"));
    reject(|e| e[9]["response"]["incomplete_details"] = json!({"reason":"limit"}));
    reject(|e| {
        e[9]["response"]["error"] = json!({"code":"subscription_sharing_usage_limit_exceeded"})
    });
    reject(|e| e[5]["error"] = json!({}));
    reject(|e| e[7]["part"]["type"] = json!("refusal"));
    reject(|e| e[9]["response"]["output"][0]["content"][0]["type"] = json!("refusal"));
}

#[test]
fn rejects_actions_and_extra_content() {
    reject(|e| e[2]["item"]["type"] = json!("function_call"));
    reject(|e| e[8]["item"]["role"] = json!("user"));
    reject(|e| e[9]["response"]["output"][0]["type"] = json!("computer_call"));
    reject(|e| {
        e[9]["response"]["output"]
            .as_array_mut()
            .unwrap()
            .push(json!({"type":"function_call"}))
    });
    reject(|e| {
        e[9]["response"]["output"][0]["content"]
            .as_array_mut()
            .unwrap()
            .push(json!({"type":"output_text","text":"extra"}))
    });
}

#[test]
fn requires_ordered_events_and_identical_final_text() {
    reject(|e| e.swap(4, 5));
    reject(|e| e[6]["sequence_number"] = json!(5));
    reject(|e| {
        e.remove(4);
    });
    reject(|e| e.push(e[9].clone()));
    reject(|e| e[5]["delta"] = json!("changed"));
    reject(|e| e[6]["text"] = json!("changed"));
    reject(|e| e[7]["part"]["text"] = json!("changed"));
    reject(|e| e[8]["item"]["content"][0]["text"] = json!("changed"));
    reject(|e| e[9]["response"]["output"][0]["content"][0]["text"] = json!("changed"));
}

#[test]
fn rejects_conflicting_payloads() {
    reject(|e| e[4]["response"] = e[9]["response"].clone());
    reject(|e| e[9]["part"] = json!({"type":"refusal","text":"no"}));
    reject(|e| e[4]["item"] = e[2]["item"].clone());
}

#[test]
fn commentary_cannot_become_a_final_answer() {
    reject(|e| e[2]["item"]["phase"] = json!("commentary"));
    reject(|e| e[9]["response"]["output"][0]["phase"] = json!("commentary"));
    let mut input = events(ANSWER);
    input[9]["response"]["output"][0]["phase"] = json!("final_answer");
    assert_eq!(parse(wire(&input).as_bytes()).unwrap(), ANSWER);
}
