mod authorization;
mod coordinates;

use super::*;
use serde_json::json;

const ANSWER: &str = r#"{"requestId":"2-1-3-7","revision":9,"from":6,"to":10,"behavior":{"text":"Calls a function","from":6,"to":10},"strengths":[],"tradeoffs":[]}"#;

fn completed(text: &str) -> (Review, Pending<'static>) {
    let (review, lease) = granted(scope(WORKSPACE).unwrap());
    let mut pending = start(current(&review), lease).unwrap();
    feed(&mut pending, text, MODEL).unwrap();
    (review, pending)
}

fn feed(pending: &mut Pending<'_>, text: &str, final_model: &str) -> Result<(), StreamError> {
    let part = json!({"type":"output_text","text":text});
    let message = json!({"type":"message","role":"assistant","id":"msg_1","status":"completed","content":[part]});
    let events = [
        json!({"type":"response.created","response":{"id":"resp_1","model":MODEL,"object":"response","output":[],"status":"in_progress"}}),
        json!({"type":"response.output_item.added","item":{"type":"message","role":"assistant","id":"msg_1","status":"in_progress","content":[]},"output_index":0}),
        json!({"type":"response.content_part.added","part":{"type":"output_text","text":""}}),
        json!({"type":"response.output_text.delta","delta":text}),
        json!({"type":"response.output_text.done","text":text}),
        json!({"type":"response.content_part.done","part":part}),
        json!({"type":"response.output_item.done","item":message,"output_index":0}),
        json!({"type":"response.completed","response":{"id":"resp_1","model":final_model,"object":"response","status":"completed","output":[message]}}),
    ];
    for (i, mut event) in events.into_iter().enumerate() {
        event["sequence_number"] = json!(i);
        if (2..=5).contains(&i) {
            event["item_id"] = json!("msg_1");
            event["output_index"] = json!(0);
            event["content_index"] = json!(0);
        }
        pending.push(format!("data: {event}\n\n").as_bytes())?;
    }
    Ok(())
}

#[test]
fn rejects_invalid_evidence_with_matching_target() {
    use crate::reviewed_selection::fixtures::{check_evidence, fixture, selection};

    let fixture = fixture();
    check_evidence(&fixture["answer"], Error::WrongCandidate, |answer| {
        let (review, lease) = granted(scope(WORKSPACE).unwrap());
        let (_, mut pending) =
            prepare(current(&review), lease, MODEL, selection(&fixture)).unwrap();
        feed(&mut pending, &answer.to_string(), MODEL).unwrap();
        pending.accept(current(&review), selection(&fixture))
    });
}

#[test]
fn a_wrong_final_model_discards_an_otherwise_matching_answer() {
    let (review, lease) = granted(scope(WORKSPACE).unwrap());
    let mut pending = start(current(&review), lease).unwrap();
    assert_eq!(
        feed(&mut pending, ANSWER, "different-model"),
        Err(StreamError::InvalidEvent)
    );
    assert_eq!(
        pending.accept(current(&review), selection()),
        Err(Error::Stream(StreamError::InvalidEvent))
    );
}

#[test]
fn escaped_request_id_matches_by_decoded_value() {
    let escaped = ANSWER.replace("2-1-3-7", r"2\u002d1-3-\u0037");
    let (review, pending) = completed(&escaped);
    assert_eq!(pending.accept(current(&review), selection()), Ok(escaped));
}

#[test]
fn only_completed_matching_candidate_is_released() {
    let (review, pending) = completed(ANSWER);
    assert_eq!(
        pending.accept(current(&review), selection()).unwrap(),
        ANSWER
    );
    let (review, lease) = granted(scope(WORKSPACE).unwrap());
    let pending = start(current(&review), lease).unwrap();
    assert_eq!(
        pending.accept(current(&review), selection()),
        Err(Error::Stream(StreamError::Interrupted))
    );
    for wrong in [
        ANSWER.replace("2-1-3-7", "2-1-3-8"),
        ANSWER.replace("2-1-3-7", r"2-1-3-\u0038"),
        ANSWER.replace(":9", ":8"),
        ANSWER.replace(":6", ":5"),
        ANSWER.replace(":10", ":11"),
    ] {
        let (review, pending) = completed(&wrong);
        assert_eq!(
            pending.accept(current(&review), selection()),
            Err(Error::WrongCandidate)
        );
    }
}

#[test]
fn duplicate_target_keys_are_rejected_before_target_matching() {
    for duplicate in [
        ANSWER.replace("2-1-3-7", r#"2-1-3-7","requestId":"2-1-3-\u0037"#),
        ANSWER.replace(":9", ":9,\"revision\":9"),
    ] {
        let (review, pending) = completed(&duplicate);
        assert_eq!(
            pending.accept(current(&review), selection()),
            Err(Error::Stream(StreamError::InvalidCandidate))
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
        let (review, pending) = completed(ANSWER);
        assert_eq!(
            pending.accept(current(&review), stale),
            Err(Error::StaleSelection)
        );
    }
}

#[test]
fn cancellation_regrant_or_workspace_change_discard_completed_text() {
    let denied = Err(Error::Blocked(Block::ConsentRequired));
    let (review, mut pending) = completed(ANSWER);
    pending.cancel();
    assert_eq!(pending.push(b""), Err(StreamError::Cancelled));
    assert_eq!(pending.accept(current(&review), selection()), denied);

    let (mut review, pending) = completed(ANSWER);
    review.consent.revoke();
    let target = scope(WORKSPACE).unwrap();
    review.consent.set_scope(Some(target.clone()));
    assert!(
        review
            .consent
            .grant(review.consent.review().unwrap(), &target)
    );
    let mut context = current(&review);
    context.access.workspace_consent = true;
    assert_eq!(pending.accept(context, selection()), denied);

    let (review, pending) = completed(ANSWER);
    let mut context = current(&review);
    context.verified_workspace_id = "43";
    assert_eq!(pending.accept(context, selection()), denied);
}

#[test]
fn acceptance_rechecks_plan_and_billing() {
    let (review, pending) = completed(ANSWER);
    let mut context = current(&review);
    context.access.permission = PlanPermission::Revoked;
    assert_eq!(
        pending.accept(context, selection()),
        Err(Error::Blocked(Block::Revoked))
    );
    let (review, pending) = completed(ANSWER);
    let mut context = current(&review);
    context.access.billing = Billing::CreditsPossible;
    assert_eq!(
        pending.accept(context, selection()),
        Err(Error::Blocked(Block::BillingNotIncluded))
    );
}
