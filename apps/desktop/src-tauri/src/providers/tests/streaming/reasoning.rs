use super::*;

fn with_reasoning(count: usize) -> Vec<Value> {
    let mut input = events(ANSWER);
    for e in &mut input[2..=8] {
        e["output_index"] = json!(count);
    }
    for i in 0..count {
        let item = json!({"type":"reasoning","id":format!("rs_{i}"),"summary":[]});
        input[9 + 2 * i]["response"]["output"]
            .as_array_mut()
            .unwrap()
            .insert(i, item.clone());
        for (offset, kind) in ["added", "done"].iter().enumerate() {
            input.insert(
                2 + 2 * i + offset,
                json!({
                    "type":format!("response.output_item.{kind}"), "item":item,"output_index":i
                }),
            );
        }
    }
    for (n, e) in input.iter_mut().enumerate() {
        e["sequence_number"] = json!(n);
    }
    input
}

#[test]
fn metadata_before_the_message_shifts_only_the_output_index() {
    for count in [1, 2, 8] {
        let input = with_reasoning(count);
        let mut stream = ResponseStream::default();
        for byte in wire(&input).bytes() {
            stream.push(&[byte]).unwrap();
        }
        assert_eq!(stream.finish().unwrap(), ANSWER);
    }
}

#[test]
fn opaque_fields_are_discarded_even_when_changed_during_generation() {
    let mut input = with_reasoning(1);
    input[2]["item"]["status"] = json!("in_progress");
    input[2]["item"]["encrypted_content"] = json!("partial");
    input[3]["item"]["status"] = json!("completed");
    input[3]["item"]["content"] = json!([]);
    input[3]["item"]["encrypted_content"] = json!("opaque-final");
    input[11]["response"]["output"][0] = input[3]["item"].clone();
    assert_eq!(parse(wire(&input).as_bytes()).unwrap(), ANSWER);
}

fn reject(change: impl FnOnce(&mut Vec<Value>)) {
    let mut input = with_reasoning(1);
    change(&mut input);
    assert_eq!(
        parse(wire(&input).as_bytes()),
        Err(StreamError::InvalidEvent)
    );
}

#[test]
fn reasoning_text_summaries_and_actions_never_become_output() {
    reject(|e| e[2]["item"]["summary"] = json!([{"type":"summary_text","text":"hidden"}]));
    reject(|e| e[3]["item"]["content"] = json!([{"type":"reasoning_text","text":"hidden"}]));
    reject(|e| e[3]["item"]["text"] = json!("hidden"));
    reject(|e| e[3]["item"]["type"] = json!("function_call"));
    reject(|e| e[3]["type"] = json!("response.reasoning_summary_text.delta"));
    reject(|e| e[4]["item"]["phase"] = json!("commentary"));
    reject(|e| e[11]["response"]["output"][0]["type"] = json!("computer_call"));
    reject(|e| {
        let output = e[11]["response"]["output"].as_array_mut().unwrap();
        output.push(output[1].clone());
    });
}

#[test]
fn stale_reordered_or_incomplete_items_fail_closed() {
    reject(|e| e[2]["item"]["id"] = json!(""));
    reject(|e| e[3]["item"]["id"] = json!("rs_old"));
    reject(|e| e[3]["item"]["status"] = json!("incomplete"));
    reject(|e| e[3]["output_index"] = json!(1));
    reject(|e| e[4]["output_index"] = json!(0));
    reject(|e| e[6]["item_id"] = json!("rs_0"));
    reject(|e| e[6]["output_index"] = json!(0));
    reject(|e| e[11]["response"]["output"][0]["id"] = json!("rs_old"));
    reject(|e| e[11]["response"]["output"][0]["status"] = json!("in_progress"));
    reject(|e| {
        e[11]["response"]["output"]
            .as_array_mut()
            .unwrap()
            .swap(0, 1)
    });
    let mut input = with_reasoning(2);
    input[13]["response"]["output"]
        .as_array_mut()
        .unwrap()
        .swap(0, 1);
    assert!(parse(wire(&input).as_bytes()).is_err());
}

#[test]
fn bounded_prefix_requires_a_complete_answer() {
    let input = with_reasoning(1);
    for n in 3..input.len() {
        assert_eq!(
            parse(wire(&input[..n]).as_bytes()),
            Err(StreamError::Interrupted)
        );
    }
    assert!(parse(wire(&with_reasoning(9)).as_bytes()).is_err());
}

#[test]
fn duplicate_ids_and_missing_final_metadata_fail_closed() {
    let mut input = with_reasoning(2);
    for i in [4, 5] {
        input[i]["item"]["id"] = json!("rs_0");
    }
    input[13]["response"]["output"][1]["id"] = json!("rs_0");
    assert_eq!(
        parse(wire(&input).as_bytes()),
        Err(StreamError::InvalidEvent)
    );
    reject(|e| {
        e[11]["response"]["output"]
            .as_array_mut()
            .unwrap()
            .remove(0);
    });
    reject(|e| e[11]["response"]["id"] = json!("resp_other"));
    reject(|e| e[11]["response"]["output"][1]["phase"] = json!("commentary"));
    reject(|e| {
        e[11]["response"]["output"][0]["summary"] = json!([{"type":"summary_text","text":"hidden"}])
    });
    reject(|e| {
        for i in [2, 3] {
            e[i]["item"]["id"] = json!("msg_test");
        }
        e[11]["response"]["output"][0]["id"] = json!("msg_test");
    });
}

#[test]
fn cancellation_during_reasoning_is_terminal() {
    let input = with_reasoning(1);
    let mut stream = ResponseStream::default();
    stream.push(wire(&input[..3]).as_bytes()).unwrap();
    stream.cancel();
    assert_eq!(
        stream.push(wire(&input[3..]).as_bytes()),
        Err(StreamError::Cancelled)
    );
    assert_eq!(stream.finish(), Err(StreamError::Cancelled));
}
