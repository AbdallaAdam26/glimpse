use super::*;
use serde_json::json;

const ANSWER: &str = r#"{"requestId":"2-1-3-7","revision":9,"from":6,"to":10,"behavior":{"text":"Calls a function","from":6,"to":10},"strengths":[],"tradeoffs":[]}"#;

fn completed(text: &str) -> (Consent, Pending<'static>) {
    let (consent, lease) = granted(scope(WORKSPACE).unwrap());
    let mut pending = start(current(&consent), lease).unwrap();
    let part = json!({"type":"output_text","text":text});
    let message = json!({"type":"message","role":"assistant","id":"msg_1","status":"completed","content":[part]});
    let events = [
        json!({"type":"response.created","response":{"id":"resp_1","object":"response","output":[],"status":"in_progress"}}),
        json!({"type":"response.output_item.added","item":{"type":"message","role":"assistant","id":"msg_1","status":"in_progress","content":[]},"output_index":0}),
        json!({"type":"response.content_part.added","part":{"type":"output_text","text":""}}),
        json!({"type":"response.output_text.delta","delta":text}),
        json!({"type":"response.output_text.done","text":text}),
        json!({"type":"response.content_part.done","part":part}),
        json!({"type":"response.output_item.done","item":message,"output_index":0}),
        json!({"type":"response.completed","response":{"id":"resp_1","object":"response","status":"completed","output":[message]}}),
    ];
    for (i, mut event) in events.into_iter().enumerate() {
        event["sequence_number"] = json!(i);
        if (2..=5).contains(&i) {
            event["item_id"] = json!("msg_1");
            event["output_index"] = json!(0);
            event["content_index"] = json!(0);
        }
        pending
            .push(format!("data: {event}\n\n").as_bytes())
            .unwrap();
    }
    (consent, pending)
}

#[test]
fn escaped_request_id_matches_by_decoded_value() {
    let escaped = ANSWER.replace("2-1-3-7", r"2\u002d1-3-\u0037");
    let (consent, pending) = completed(&escaped);
    assert_eq!(pending.accept(current(&consent), selection()), Ok(escaped));
}

#[test]
fn only_completed_matching_candidate_is_released() {
    let (consent, pending) = completed(ANSWER);
    assert_eq!(
        pending.accept(current(&consent), selection()).unwrap(),
        ANSWER
    );
    let (consent, lease) = granted(scope(WORKSPACE).unwrap());
    let pending = start(current(&consent), lease).unwrap();
    assert_eq!(
        pending.accept(current(&consent), selection()),
        Err(Error::Stream(StreamError::Interrupted))
    );
    for wrong in [
        ANSWER.replace("2-1-3-7", "2-1-3-8"),
        ANSWER.replace("2-1-3-7", r"2-1-3-\u0038"),
        ANSWER.replace("2-1-3-7", r#"2-1-3-7","requestId":"2-1-3-\u0037"#),
        ANSWER.replace(":9", ":8"),
        ANSWER.replace(":6", ":5"),
        ANSWER.replace(":10", ":11"),
        ANSWER.replace(":9", ":9,\"revision\":9"),
    ] {
        let (consent, pending) = completed(&wrong);
        assert_eq!(
            pending.accept(current(&consent), selection()),
            Err(Error::WrongCandidate)
        );
    }
}

#[test]
fn selection_must_still_match_in_full() {
    for stale in [
        Selection {
            request_id: "1-1-1-1",
            ..selection()
        },
        Selection {
            revision: 10,
            ..selection()
        },
        Selection {
            from: 5,
            ..selection()
        },
        Selection {
            to: 11,
            ..selection()
        },
        Selection {
            complete: false,
            ..selection()
        },
        Selection {
            first_line: 3,
            ..selection()
        },
        Selection {
            source: "🐍()",
            ..selection()
        },
    ] {
        let (consent, pending) = completed(ANSWER);
        assert_eq!(
            pending.accept(current(&consent), stale),
            Err(Error::StaleSelection)
        );
    }
}

#[test]
fn cancellation_regrant_or_workspace_change_discard_completed_text() {
    let denied = Err(Error::Blocked(Block::ConsentRequired));
    let (consent, mut pending) = completed(ANSWER);
    pending.cancel();
    assert_eq!(pending.push(b""), Err(StreamError::Cancelled));
    assert_eq!(pending.accept(current(&consent), selection()), denied);

    let (mut consent, pending) = completed(ANSWER);
    consent.revoke();
    let target = scope(WORKSPACE).unwrap();
    consent.set_scope(Some(target.clone()));
    assert!(consent.grant(consent.review().unwrap(), &target));
    let mut context = current(&consent);
    context.access.workspace_consent = true;
    assert_eq!(pending.accept(context, selection()), denied);

    let (consent, pending) = completed(ANSWER);
    let mut context = current(&consent);
    context.verified_workspace_id = "43";
    assert_eq!(pending.accept(context, selection()), denied);
}

#[test]
fn acceptance_rechecks_plan_and_billing() {
    let (consent, pending) = completed(ANSWER);
    let mut context = current(&consent);
    context.access.permission = PlanPermission::Revoked;
    assert_eq!(
        pending.accept(context, selection()),
        Err(Error::Blocked(Block::Revoked))
    );
    let (consent, pending) = completed(ANSWER);
    let mut context = current(&consent);
    context.access.billing = Billing::CreditsPossible;
    assert_eq!(
        pending.accept(context, selection()),
        Err(Error::Blocked(Block::BillingNotIncluded))
    );
}
