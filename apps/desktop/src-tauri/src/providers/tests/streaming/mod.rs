use super::*;
use serde_json::{Value, json};

mod framing;
mod reasoning;
mod rejection;

const ANSWER: &str = r#"{"requestId":"1-2-3-4","revision":1,"from":0,"to":4,"behavior":{"text":"Reads 茶 🦀","from":0,"to":4},"strengths":[],"tradeoffs":[]}"#;

fn events(text: &str) -> Vec<Value> {
    let part = json!({"type":"output_text","text":text,"annotations":[]});
    let message = json!({"id":"msg_test","type":"message","role":"assistant","status":"completed","content":[part]});
    let start = json!({"id":"resp_test","object":"response","model":"gpt-6.1-sol","status":"in_progress","output":[]});
    let split = text.char_indices().nth(5).map_or(0, |(i, _)| i);
    let mut events = vec![
        json!({"type":"response.created","response":start}),
        json!({"type":"response.in_progress","response":start}),
        json!({"type":"response.output_item.added","output_index":0,"item":{
            "id":"msg_test","type":"message","role":"assistant","status":"in_progress","content":[]
        }}),
        json!({"type":"response.content_part.added","part":{"type":"output_text","text":""}}),
        json!({"type":"response.output_text.delta","delta":&text[..split]}),
        json!({"type":"response.output_text.delta","delta":&text[split..]}),
        json!({"type":"response.output_text.done","text":text}),
        json!({"type":"response.content_part.done","part":part}),
        json!({"type":"response.output_item.done","output_index":0,"item":message}),
        json!({"type":"response.completed","response":{
            "id":"resp_test","object":"response","model":"gpt-6.1-sol","status":"completed","error":null,
            "incomplete_details":null,"output":[message]
        }}),
    ];
    for (i, event) in events.iter_mut().enumerate() {
        event["sequence_number"] = json!(i);
        if (3..=7).contains(&i) {
            event["item_id"] = json!("msg_test");
            event["output_index"] = json!(0);
            event["content_index"] = json!(0);
        }
    }
    events
}

fn wire(events: &[Value]) -> String {
    events.iter().map(|e| format!("data: {e}\n\n")).collect()
}

fn parse(bytes: &[u8]) -> Result<String, StreamError> {
    let mut stream = ResponseStream::default();
    stream.push(bytes)?;
    stream.finish()
}

#[test]
fn unicode_and_frame_boundaries_can_split_at_every_byte() {
    let wire = wire(&events(ANSWER));
    for width in [1, 2, 3, 7, 1024, wire.len()] {
        let mut stream = ResponseStream::default();
        for chunk in wire.as_bytes().chunks(width) {
            stream.push(chunk).unwrap();
        }
        assert_eq!(stream.finish().unwrap(), ANSWER);
    }
}

#[test]
fn cancellation_mid_utf8_delta_rejects_late_bytes_and_replacement_stream() {
    let original = wire(&events(ANSWER));
    let split = original.find('🦀').unwrap() + 1;
    let replacement = wire(&events(&ANSWER.replace("1-2-3-4", "1-2-3-5")));
    let mut stream = ResponseStream::default();
    stream.push(&original.as_bytes()[..split]).unwrap();
    stream.cancel();
    for late in [&original.as_bytes()[split..], replacement.as_bytes()] {
        assert_eq!(stream.push(late), Err(StreamError::Cancelled));
    }
    assert_eq!(stream.finish(), Err(StreamError::Cancelled));
}

#[test]
fn cancellation_discards_partial_and_completed_text() {
    let events = events(ANSWER);
    for end in 0..=events.len() {
        let mut stream = ResponseStream::default();
        stream.push(wire(&events[..end]).as_bytes()).unwrap();
        stream.cancel();
        assert_eq!(
            stream.push(wire(&events[end..]).as_bytes()),
            Err(StreamError::Cancelled)
        );
        assert_eq!(stream.finish(), Err(StreamError::Cancelled));
    }
}
