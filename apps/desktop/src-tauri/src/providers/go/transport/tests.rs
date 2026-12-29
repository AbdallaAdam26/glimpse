use super::*;
use crate::{
    consent::{Consent, Lease},
    go_gate::{self, Current},
    providers::go::{self, Access, BalanceFallback, Coverage, Policy, Privacy, Session},
    reviewed_selection::fixtures::{fixture, selection},
};
use serde_json::json;

const NOW: u64 = 1_893_456_000_000;

fn granted() -> (Consent, Lease) {
    let scope = go_gate::scope("fixture").unwrap();
    let mut consent = Consent::default();
    consent.set_scope(Some(scope.clone()));
    assert!(consent.grant(consent.review().unwrap(), &scope));
    let lease = consent.lease(&scope).unwrap();
    (consent, lease)
}

fn with_gate(test: impl FnOnce(Current<'_>, &SessionId, Lease)) {
    let (consent, lease) = granted();
    let mut session = Session::default();
    let id = session.begin();
    let access = id.bind_access(Access {
        workspace_consent: false,
        model_request_allowed: true,
        coverage: Coverage::Covered,
        privacy: Privacy::Approved,
        balance_fallback: BalanceFallback::ProviderManaged,
    });
    let meter = json!({"status":"ok","percent":10,"resetsAt":"2030-01-02T00:00:00Z"});
    let meters = json!({"usage":{"rolling":meter,"weekly":meter,"monthly":meter}});
    let usage = id
        .parse_usage(200, meters.to_string().as_bytes(), NOW)
        .unwrap();
    let catalog = id
        .parse_catalog(
            200,
            include_bytes!("../../../../tests/fixtures/go_catalog.json"),
            NOW,
        )
        .unwrap();
    test(
        Current {
            verified_workspace_id: "fixture",
            consent: &consent,
            policy: Policy::SelectionOnly,
            session: &session,
            access: &access,
            usage: Some(&usage),
            catalog: Some(&catalog),
        },
        &id,
        lease,
    );
}

fn body() -> String {
    super::super::prepare_body(&selection(&fixture())).unwrap()
}

#[test]
fn factory_matches_worker_and_rejects_cancelled_or_foreign_calls_before_http() {
    let (_consent, lease) = granted();
    let mut session = Session::default();
    let id = session.begin();
    let other = session.begin();
    let mut independent = Session::default();
    let foreign = independent.begin();
    let cancelled = AtomicBool::new(true);
    fn worker_contract(
        _: impl FnOnce(
            &go::SessionId,
            &str,
            &AtomicBool,
            &Lease,
        ) -> Result<(u16, Vec<u8>), go::TransportError>
        + Send,
    ) {
    }
    worker_contract(go::message_sender(&other, "fixture", "fixture"));
    let denied = |_: Message<'_>, _: &Guard<'_>| panic!("unexpected HTTP");
    let send = sender(&other, "fixture", "fixture", denied);
    assert_eq!(
        send(&other, &body(), &cancelled, &lease),
        Err(TransportError::Cancelled)
    );
    cancelled.store(false, Ordering::Release);
    for (expected, current) in [(&id, &other), (&id, &id), (&other, &foreign)] {
        let send = sender(expected, "fixture", "fixture", denied);
        assert_eq!(
            send(current, &body(), &cancelled, &lease),
            Err(TransportError::SessionChanged)
        );
    }
    for (key, conversation) in [
        ("fixture\r\n", "fixture"),
        ("fixture", "fixture\""),
        ("", "fixture"),
        ("fixture", ""),
    ] {
        let send = sender(&other, key, conversation, denied);
        assert_eq!(
            send(&other, &body(), &cancelled, &lease),
            Err(TransportError::InvalidHeader)
        );
    }
    for invalid in [
        "{}".into(),
        body().replace("qwen3.8-flash", "fixture"),
        body().replace("false", "true"),
        body().replace("function", "password = 'fixture'"),
    ] {
        let send = sender(&other, "fixture", "fixture", denied);
        assert_eq!(
            send(&other, &invalid, &cancelled, &lease),
            Err(TransportError::InvalidRequest)
        );
    }
}

#[test]
fn injection_round_trips_through_the_original_gate() {
    round_trip(json!({"input_tokens":10,"output_tokens":20,"cost":0,
        "opencode":{"billing_source":"go","allowance":1}}));
}

#[test]
fn balance_response_uses_same_go_destination_and_original_gate() {
    round_trip(json!({"input_tokens":10,"output_tokens":20,"cost":0.00412,
        "opencode":{"billing_source":"balance","list_cost":0.00412}}));
}

fn round_trip(usage: serde_json::Value) {
    let f = fixture();
    with_gate(|current, id, lease| {
        let fresh = Current { ..current };
        let (body, pending) = go_gate::prepare(current, id, lease, selection(&f), NOW).unwrap();
        let dispatch = pending
            .authorize(Current { ..fresh }, &selection(&f), NOW)
            .unwrap();
        let send = sender(id, "fixture", "fixture-session", |message, guard| {
            assert_eq!(message.body, body);
            let request = http::request(&http::client()?, message)?;
            assert_eq!(
                request.timeout().copied(),
                Some(std::time::Duration::from_secs(60))
            );
            assert_eq!(
                request.url().as_str(),
                "https://opencode.ai/inference/go/anthropic/v1/messages"
            );
            assert_eq!(request.method(), "POST");
            assert!(request.headers()["authorization"].is_sensitive());
            assert!(request.headers()["x-opencode-session"].is_sensitive());
            assert_eq!(request.headers()["user-agent"], AGENT);
            assert_eq!(request.headers()["content-type"], "application/json");
            assert_eq!(request.body().unwrap().as_bytes(), Some(body.as_bytes()));
            let reply = json!({
                "id":"fixture","type":"message","role":"assistant","model":"qwen3.8-flash",
                "stop_reason":"end_turn","stop_sequence":null,
                "content":[{"type":"text","text":f["answer"].to_string()}],
                "usage":usage
            });
            http::read_response(200, None, reply.to_string().as_bytes(), guard)
        });
        let reply = dispatch.exchange(&AtomicBool::new(false), send).unwrap();
        assert_eq!(
            reply.accept(fresh, selection(&f), NOW + 1).unwrap(),
            f["answer"].to_string()
        );
    });
}

#[test]
fn cancellation_or_rotation_during_exchange_discards_response() {
    let (_consent, lease) = granted();
    let mut session = Session::default();
    let id = session.begin();
    let flag = AtomicBool::new(false);
    let send = sender(&id, "fixture", "fixture", |_, _| {
        flag.store(true, Ordering::Release);
        Ok((200, vec![1]))
    });
    assert_eq!(
        send(&id, &body(), &flag, &lease),
        Err(TransportError::Cancelled)
    );
    flag.store(false, Ordering::Release);
    let send = sender(&id, "fixture", "fixture", |_, _| {
        session.revoke();
        Ok((200, vec![1]))
    });
    assert_eq!(
        send(&id, &body(), &flag, &lease),
        Err(TransportError::SessionChanged)
    );
}

#[test]
fn timeout_or_revocation_at_eof_discards_buffered_bytes() {
    use std::io::{ErrorKind, Read};

    struct Tail<'a>(Option<&'a mut Consent>);
    impl Read for Tail<'_> {
        fn read(&mut self, _: &mut [u8]) -> std::io::Result<usize> {
            if let Some(consent) = self.0.take() {
                consent.revoke();
                Ok(0)
            } else {
                Err(ErrorKind::TimedOut.into())
            }
        }
    }

    for revoke in [false, true] {
        let (mut consent, lease) = granted();
        let mut session = Session::default();
        let id = session.begin();
        let send = sender(&id, "fixture", "fixture", |_, guard| {
            let bytes = b"{}".as_slice().chain(Tail(revoke.then_some(&mut consent)));
            http::read_response(200, Some(2), bytes, guard)
        });
        let expected = if revoke {
            TransportError::Cancelled
        } else {
            TransportError::Network
        };
        assert_eq!(
            send(&id, &body(), &AtomicBool::new(false), &lease),
            Err(expected)
        );
    }
}

#[test]
fn cancellation_after_first_chunk_stops_the_next_read() {
    struct FirstChunk<'a>(&'a AtomicBool);
    impl std::io::Read for FirstChunk<'_> {
        fn read(&mut self, buffer: &mut [u8]) -> std::io::Result<usize> {
            assert!(!self.0.swap(true, Ordering::AcqRel));
            buffer[0] = b'{';
            Ok(1)
        }
    }
    let (_consent, lease) = granted();
    let mut session = Session::default();
    let id = session.begin();
    let flag = AtomicBool::new(false);
    let guard = Guard {
        expected: &id,
        current: &id,
        cancelled: &flag,
        lease: &lease,
    };
    assert_eq!(
        http::read_response(200, None, FirstChunk(&flag), &guard),
        Err(TransportError::Cancelled)
    );
}

#[test]
fn bounds_reads_and_discards_error_bodies() {
    let (_consent, lease) = granted();
    let mut session = Session::default();
    let id = session.begin();
    let flag = AtomicBool::new(false);
    let guard = Guard {
        expected: &id,
        current: &id,
        cancelled: &flag,
        lease: &lease,
    };
    for status in [201, 301, 307, 308, 401, 429, 500] {
        let err = http::read_response(status, None, "fixture".as_bytes(), &guard).unwrap_err();
        assert_eq!(err, TransportError::Status(status));
        assert!(!format!("{err:?}").contains("fixture"));
    }
    assert_eq!(
        http::read_response(200, None, &[][..], &guard),
        Err(TransportError::InvalidResponse)
    );
    assert_eq!(
        http::read_response(200, Some(9), "fixture".as_bytes(), &guard),
        Err(TransportError::InvalidResponse)
    );
    let exact = vec![1; MAX_BYTES];
    assert_eq!(
        http::read_response(200, None, exact.as_slice(), &guard)
            .unwrap()
            .1
            .len(),
        MAX_BYTES
    );
    assert_eq!(
        http::read_response(200, None, std::io::repeat(0), &guard),
        Err(TransportError::TooLarge)
    );
    assert_eq!(
        http::read_response(200, Some(u64::MAX), std::io::empty(), &guard),
        Err(TransportError::TooLarge)
    );
}

#[test]
fn revoke_during_preparation_stops_before_execute() {
    let (mut consent, lease) = granted();
    let mut session = Session::default();
    let id = session.begin();
    let mut calls = 0;
    let send = sender(&id, "fixture", "fixture", |_, guard| {
        guard.check()?;
        consent.revoke();
        http::execute_checked(
            || guard.check(),
            || {
                calls += 1;
                Ok::<_, ()>((200, vec![]))
            },
        )
    });
    let result = send(&id, &body(), &AtomicBool::new(false), &lease);
    assert_eq!(calls, 0);
    assert_eq!(result, Err(TransportError::Cancelled));
}
