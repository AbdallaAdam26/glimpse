use super::*;

#[test]
fn handles_named_events_comments_multiple_data_lines_and_line_endings() {
    for nl in ["\n", "\r\n", "\r"] {
        let mut input = String::from("\u{feff}: heartbeat\n\n");
        for event in events(ANSWER) {
            let kind = event["type"].as_str().unwrap();
            let value = event.to_string().replacen('{', "{\ndata:", 1);
            input.push_str(&format!("event: {kind}\ndata: {value}\n\n"));
        }
        let mut stream = ResponseStream::default();
        for byte in input.replace('\n', nl).bytes() {
            stream.push(&[byte]).unwrap();
        }
        assert_eq!(stream.finish().unwrap(), ANSWER);
    }
}

#[test]
fn rejects_invalid_utf8_fields_names_and_json() {
    let wire = wire(&events(ANSWER));
    for prefix in [
        "event: error\n",
        "event: response.created\nevent: response.created\n",
        "data: {\n\n",
        "data: [DONE]\n\n",
        "id: other\n",
        "data: {}\n\n",
    ] {
        assert!(parse(format!("{prefix}{wire}").as_bytes()).is_err());
    }
    let mut bytes = wire.into_bytes();
    let i = bytes.iter().position(|&b| b >= 128).unwrap();
    bytes[i] = 0xff;
    assert_eq!(parse(&bytes), Err(StreamError::InvalidFrame));
}

#[test]
fn every_truncated_event_and_partial_tail_fails() {
    let events = events(ANSWER);
    for end in 0..events.len() {
        assert_eq!(
            parse(wire(&events[..end]).as_bytes()),
            Err(StreamError::Interrupted)
        );
    }
    let wire = wire(&events);
    assert_eq!(
        parse(&wire.as_bytes()[..wire.len() - 1]),
        Err(StreamError::Interrupted)
    );
    for suffix in ["data:", "event: error\n", "data: {}\n", "data: [DONE]\n\n"] {
        assert!(parse(format!("{wire}{suffix}").as_bytes()).is_err());
    }
}

#[test]
fn bounds_frames_and_cumulative_input_even_for_comments() {
    let mut stream = ResponseStream::default();
    assert_eq!(
        stream.push(&vec![b'a'; 128 * 1024 + 1]),
        Err(StreamError::LimitExceeded)
    );
    assert_eq!(stream.finish(), Err(StreamError::LimitExceeded));
    let mut stream = ResponseStream::default();
    let chunk = ":x\n\n".repeat(1024);
    for _ in 0..512 {
        stream.push(chunk.as_bytes()).unwrap();
    }
    assert_eq!(stream.push(b"x"), Err(StreamError::LimitExceeded));
}

#[test]
fn counts_utf16_units_and_requires_a_json_object() {
    let exact = format!(r#"{{"x":"{}"}}"#, "🦀".repeat(4092));
    assert_eq!(exact.encode_utf16().count(), 8192);
    assert_eq!(parse(wire(&events(&exact)).as_bytes()).unwrap(), exact);
    assert_eq!(
        parse(wire(&events(&(exact + " "))).as_bytes()),
        Err(StreamError::LimitExceeded)
    );
    for text in [" ", "[]", "{", "{}{}", "null"] {
        assert_eq!(
            parse(wire(&events(text)).as_bytes()),
            Err(StreamError::InvalidCandidate)
        );
    }
}
