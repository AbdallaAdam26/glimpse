use super::*;
use crate::providers::go::{Access, BalanceFallback, Coverage, Policy, Privacy, Session};
use serde_json::json;

fn meters(status: &str) -> Vec<u8> {
    let m = json!({"status":status,"percent":10,"resetsAt":"2099-01-02T00:00:00Z"});
    json!({"usage":{"rolling":m,"weekly":m,"monthly":m}})
        .to_string()
        .into_bytes()
}

#[test]
fn fixed_authenticated_gets_bind_both_snapshots_to_one_generation() {
    let mut session = Session::default();
    let id = session.begin();
    let flag = AtomicBool::new(false);
    let inspect = |r: Request, path: &str| {
        assert_eq!(r.method(), "GET");
        assert_eq!(
            r.url().as_str(),
            format!("https://opencode.ai/inference/go/v1/{path}")
        );
        assert!(r.body().is_none());
        assert_eq!(r.timeout(), Some(&Duration::from_secs(15)));
        assert!(r.headers()[AUTHORIZATION].is_sensitive());
        assert_eq!(r.headers()[AUTHORIZATION], "Bearer fixture");
        assert_eq!(r.headers()[USER_AGENT], AGENT);
        assert!(!r.headers().contains_key("x-opencode-session"));
    };
    let catalog = fetch(
        Endpoint::Catalog,
        &id,
        "fixture",
        &flag,
        |_, r, limit, check| {
            inspect(r, "models");
            assert_eq!(limit, 256 * 1024);
            http::read_bounded(
                200,
                None,
                include_bytes!("../../../../../tests/fixtures/go_catalog.json").as_slice(),
                limit,
                check,
            )
        },
        catalog_response,
    )
    .unwrap();
    let usage = fetch(
        Endpoint::Usage,
        &id,
        "fixture",
        &flag,
        |_, r, limit, check| {
            inspect(r, "usage");
            assert_eq!(limit, 4096);
            http::read_bounded(200, None, meters("ok").as_slice(), limit, check)
        },
        usage_response,
    )
    .unwrap();
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_millis() as u64;
    let access = id.bind_access(Access {
        workspace_consent: false,
        model_request_allowed: true,
        privacy: Privacy::Approved,
        coverage: Coverage::Covered,
        balance_fallback: BalanceFallback::ProviderManaged,
    });
    assert!(session.catalog_current(&id, &catalog, now));
    let check = |session: &Session, consent| {
        Policy::SelectionOnly.check_bound_selection(
            session,
            &id,
            &access,
            Some(&usage),
            consent,
            now,
        )
    };
    assert_eq!(check(&session, true), Ok(()));
    assert_eq!(check(&session, false), Err(Block::ConsentRequired));
    session.revoke();
    assert!(!session.catalog_current(&id, &catalog, now));
    assert_eq!(check(&session, true), Err(Block::CoverageUnverified));
}

#[test]
fn invalid_connections_and_cancelled_refreshes_never_publish_evidence() {
    let mut session = Session::default();
    let id = session.begin();
    let flag = AtomicBool::new(false);
    for key in ["", "fixture\r\nfixture", " fixture", &"x".repeat(4097)] {
        let result = fetch(
            Endpoint::Usage,
            &id,
            key,
            &flag,
            |_, _, _, _| panic!("unexpected GET"),
            usage_response,
        );
        assert_eq!(result.err(), Some(TransportError::InvalidHeader));
    }
    let result = fetch(
        Endpoint::Usage,
        &id,
        "fixture",
        &flag,
        |_, _, _, _| {
            flag.store(true, Ordering::Release);
            Ok((200, meters("ok")))
        },
        usage_response,
    );
    assert_eq!(result.err(), Some(TransportError::Cancelled));
    flag.store(false, Ordering::Release);
    let result = fetch(
        Endpoint::Catalog,
        &id,
        "fixture",
        &flag,
        |_, _, _, _| {
            session.revoke();
            Ok((200, vec![]))
        },
        catalog_response,
    );
    assert_eq!(result.err(), Some(TransportError::SessionChanged));
}

#[test]
fn quota_status_and_body_limits_stop_without_retry() {
    let mut session = Session::default();
    let id = session.begin();
    for (status, bytes, expected) in [
        (429, meters("ok"), TransportError::Status(429)),
        (401, vec![], TransportError::Status(401)),
        (200, meters("rate-limited"), TransportError::LimitReached),
        (200, vec![0; 4097], TransportError::TooLarge),
        (200, b"{}".to_vec(), TransportError::InvalidResponse),
    ] {
        let result = fetch(
            Endpoint::Usage,
            &id,
            "fixture",
            &AtomicBool::new(false),
            |_, _, limit, check| http::read_bounded(status, None, bytes.as_slice(), limit, check),
            usage_response,
        );
        assert_eq!(result.err(), Some(expected));
    }
}
