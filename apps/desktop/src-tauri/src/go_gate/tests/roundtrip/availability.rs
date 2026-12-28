use super::*;

#[test]
fn missing_foreign_and_expired_catalogs_block_both_stages() {
    let mut consent = Consent::default();
    let target = scope(WORKSPACE).unwrap();
    grant(&mut consent, target.clone());
    let fixture = fixture();
    let reply = message(&fixture["answer"]);
    let active = account();
    let other = account();
    let expired = catalog(&active.id, NOW - 60_000);
    let future = catalog(&active.id, NOW + 2);
    for evidence in [None, Some(&other.catalog), Some(&expired), Some(&future)] {
        let context = || Current {
            catalog: evidence,
            ..current(&consent, &active)
        };
        let lease = consent.lease(&target).unwrap();
        assert_eq!(
            prepare(context(), &active.id, lease, selection(&fixture), NOW).err(),
            Some(Error::CatalogUnavailable)
        );
        let pending = start(&fixture, &consent, &active);
        assert_eq!(
            pending.accept(context(), selection(&fixture), NOW + 1, 200, &reply),
            Err(Error::CatalogUnavailable)
        );
    }
}

#[test]
fn catalog_can_expire_before_usage_and_refresh_only_under_the_original_session() {
    let mut consent = Consent::default();
    grant(&mut consent, scope(WORKSPACE).unwrap());
    let fixture = fixture();
    let reply = message(&fixture["answer"]);
    let mut active = account();
    active.catalog = catalog(&active.id, NOW - 59_999);
    let expired = start(&fixture, &consent, &active);
    let refreshed = start(&fixture, &consent, &active);
    let accept = |pending: Pending<'_>, account: &Account| {
        pending.accept(
            current(&consent, account),
            selection(&fixture),
            NOW + 1,
            200,
            &reply,
        )
    };
    assert_eq!(accept(expired, &active), Err(Error::CatalogUnavailable));
    active.catalog = catalog(&active.id, NOW + 1);
    assert_eq!(
        accept(refreshed, &active),
        Ok(fixture["answer"].to_string())
    );
}

fn rejects_privacy_change(flag: &str, value: bool) {
    let mut consent = Consent::default();
    grant(&mut consent, scope(WORKSPACE).unwrap());
    let active = account();
    let fixture = fixture();
    let pending = start(&fixture, &consent, &active);
    let mut evidence = Some(active.catalog);
    assert!(
        active
            .session
            .catalog_current(&active.id, evidence.as_ref().unwrap(), NOW + 1)
    );

    let mut refreshed: Value =
        serde_json::from_str(include_str!("../../../../tests/fixtures/go_catalog.json")).unwrap();
    let field = &mut refreshed["data"][0]["go"][flag];
    assert_eq!(*field, !value);
    *field = json!(value);
    evidence = active
        .id
        .parse_catalog(200, refreshed.to_string().as_bytes(), NOW + 1);
    assert!(evidence.is_none(), "unexpectedly accepted changed {flag}");

    let context = Current {
        verified_workspace_id: WORKSPACE,
        consent: &consent,
        policy: Policy::SelectionOnly,
        session: &active.session,
        access: &active.access,
        usage: Some(&active.usage),
        catalog: evidence.as_ref(),
    };
    assert_eq!(
        pending.accept(
            context,
            selection(&fixture),
            NOW + 1,
            200,
            &message(&fixture["answer"])
        ),
        Err(Error::CatalogUnavailable)
    );
}

#[test]
fn pending_answer_is_blocked_when_refresh_enables_training() {
    rejects_privacy_change("training", true);
}

#[test]
fn pending_answer_is_blocked_when_refresh_limits_regions() {
    rejects_privacy_change("limited_regions", true);
}

#[test]
fn pending_answer_is_blocked_when_refresh_disables_zero_retention() {
    rejects_privacy_change("zdr", false);
}
