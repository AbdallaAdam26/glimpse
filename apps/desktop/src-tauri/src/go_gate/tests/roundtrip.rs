mod authorization;
mod availability;

use super::*;
use crate::reviewed_selection::fixtures::{check_evidence, fixture, selection};
use serde_json::Value;

#[test]
fn rejects_invalid_evidence_with_matching_target() {
    let fixture = fixture();
    let mut consent = Consent::default();
    grant(&mut consent, scope(WORKSPACE).unwrap());
    let account = account();
    check_evidence(&fixture["answer"], Error::WrongCandidate, |answer| {
        start(&fixture, &consent, &account).accept(
            current(&consent, &account),
            selection(&fixture),
            NOW,
            200,
            &message(answer),
        )
    });
}

fn message(answer: &Value) -> Vec<u8> {
    serde_json::to_vec(&json!({
        "id":"msg_synthetic", "type":"message", "role":"assistant", "model":"qwen3.8-flash",
        "stop_reason":"end_turn", "stop_sequence":null,
        "content":[{"type":"text", "text":answer.to_string()}],
        "usage":{"input_tokens":10, "output_tokens":20, "cost":0,
            "opencode":{"billing_source":"go", "allowance":1}}
    }))
    .unwrap()
}

fn start<'a>(fixture: &'a Value, consent: &Consent, account: &Account) -> Pending<'a> {
    let lease = consent.lease(&scope(WORKSPACE).unwrap()).unwrap();
    prepare(
        current(consent, account),
        &account.id,
        lease,
        selection(fixture),
        NOW,
    )
    .unwrap()
    .1
}

#[test]
fn http_permission_and_quota_rejections_stop_before_reading_an_answer() {
    let fixture = fixture();
    let mut consent = Consent::default();
    grant(&mut consent, scope(WORKSPACE).unwrap());
    let account = account();
    for (code, error) in [
        (401, TransportFailure::Permission),
        (403, TransportFailure::Permission),
        (429, TransportFailure::Limit),
        (503, TransportFailure::Unavailable),
    ] {
        let dispatch = start(&fixture, &consent, &account)
            .authorize(current(&consent, &account), &selection(&fixture), NOW)
            .unwrap();
        let result = dispatch.exchange(&Default::default(), |_, _, _, _| {
            Err(go::TransportError::Status(code))
        });
        assert_eq!(result.err(), Some(error));
    }
}

#[test]
fn reviewed_body_and_verified_message_round_trip() {
    let fixture = fixture();
    let mut consent = Consent::default();
    let account = account();
    let lease = grant(&mut consent, scope(WORKSPACE).unwrap());
    let (mut body, pending) = prepare(
        current(&consent, &account),
        &account.id,
        lease,
        selection(&fixture),
        NOW,
    )
    .unwrap();
    let request: Value = serde_json::from_str(&body).unwrap();
    assert_eq!(request["model"], "qwen3.8-flash");
    assert_eq!(
        request["messages"],
        json!([{"role":"user","content":fixture["source"]}])
    );
    assert_eq!(request["stream"], false);
    let answer = &fixture["answer"];
    let original = body.clone();
    let mut other = selection(&fixture);
    other.revision += 1;
    body = go::prepare_body(&other).unwrap();
    assert_ne!(original, body);
    let dispatch = pending
        .authorize(current(&consent, &account), &selection(&fixture), NOW)
        .unwrap();
    let reply = dispatch
        .send_with(&Default::default(), |_, sent, _| {
            assert_eq!(sent, original);
            assert_ne!(sent, body);
            Ok::<_, ()>((200, message(answer)))
        })
        .unwrap();
    let result = reply.accept(current(&consent, &account), selection(&fixture), NOW + 1);
    assert_eq!(result, Ok(answer.to_string()));
}

#[test]
fn preparation_requires_current_access_usage_and_complete_selection() {
    let fixture = fixture();
    let mut consent = Consent::default();
    let account = account();
    let lease = grant(&mut consent, scope(WORKSPACE).unwrap());
    lease.cancel();
    let check = |lease, selection, now| {
        prepare(
            current(&consent, &account),
            &account.id,
            lease,
            selection,
            now,
        )
        .err()
    };
    assert_eq!(
        check(lease, selection(&fixture), NOW),
        Some(Error::Blocked(Block::ConsentRequired))
    );
    let fresh = || consent.lease(&scope(WORKSPACE).unwrap()).unwrap();
    assert_eq!(
        check(fresh(), selection(&fixture), NOW + 60_000),
        Some(Error::Blocked(Block::UsageStale))
    );
    let incomplete = Selection {
        complete: false,
        ..selection(&fixture)
    };
    assert_eq!(
        check(fresh(), incomplete, NOW),
        Some(Error::InvalidSelection)
    );
}

#[test]
fn acceptance_rechecks_consent_usage_and_billing_before_releasing_text() {
    let fixture = fixture();
    let reply = message(&fixture["answer"]);
    let account = account();
    let mut consent = Consent::default();
    grant(&mut consent, scope(WORKSPACE).unwrap());
    let pending = || start(&fixture, &consent, &account);
    let accept = |pending: Pending<'_>, context, now| {
        pending.accept(context, selection(&fixture), now, 200, &reply)
    };
    let context = || current(&consent, &account);
    let mut disabled = context();
    disabled.policy = Policy::default();
    assert_eq!(
        accept(pending(), disabled, NOW),
        Err(Error::Blocked(Block::Disabled))
    );
    assert_eq!(
        accept(pending(), context(), NOW + 60_000),
        Err(Error::Blocked(Block::UsageStale))
    );
    let mut changed = context();
    let unknown = account.id.bind_access(Access {
        balance_fallback: BalanceFallback::Unknown,
        ..facts()
    });
    changed.access = &unknown;
    assert_eq!(
        accept(pending(), changed, NOW),
        Err(Error::Blocked(Block::BalanceRisk))
    );
    let cancelled = pending();
    cancelled.cancel();
    assert_eq!(
        accept(cancelled, context(), NOW),
        Err(Error::Blocked(Block::ConsentRequired))
    );
    let revoked = pending();
    consent.revoke();
    grant(&mut consent, scope(WORKSPACE).unwrap());
    assert_eq!(
        revoked.accept(
            current(&consent, &account),
            selection(&fixture),
            NOW,
            200,
            &reply
        ),
        Err(Error::Blocked(Block::ConsentRequired))
    );
}

#[test]
fn rejects_stale_source_crossed_responses_and_failed_envelopes() {
    let fixture = fixture();
    let mut consent = Consent::default();
    grant(&mut consent, scope(WORKSPACE).unwrap());
    let account = account();
    let accept = |selection, status, body: &[u8]| {
        start(&fixture, &consent, &account).accept(
            current(&consent, &account),
            selection,
            NOW,
            status,
            body,
        )
    };
    let answer = &fixture["answer"];
    let reply = message(answer);
    let changed = selection(&fixture).source.replace("🌱", "🍁");
    let stale = Selection {
        source: &changed,
        ..selection(&fixture)
    };
    assert_eq!(accept(stale, 200, &reply), Err(Error::StaleSelection));
    let mut crossed = answer.clone();
    crossed["requestId"] = json!("7-2-4-8");
    assert_eq!(
        accept(selection(&fixture), 200, &message(&crossed)),
        Err(Error::WrongCandidate)
    );
    assert_eq!(
        accept(selection(&fixture), 403, &reply),
        Err(Error::Message(MessageError::HttpStatus))
    );
    let mut unverified: Value = serde_json::from_slice(&reply).unwrap();
    unverified["usage"]["opencode"]["estimated"] = json!(true);
    assert_eq!(
        accept(
            selection(&fixture),
            200,
            &serde_json::to_vec(&unverified).unwrap()
        ),
        Err(Error::Message(MessageError::BillingUnverified))
    );
}
