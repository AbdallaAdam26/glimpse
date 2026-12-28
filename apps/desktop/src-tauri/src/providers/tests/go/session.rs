use super::*;

fn usage(id: &SessionId) -> BoundUsage {
    id.parse_usage(200, snapshot().to_string().as_bytes(), NOW)
        .unwrap()
}

fn check(
    session: &Session,
    expected: &SessionId,
    access: &BoundAccess,
    meters: &BoundUsage,
) -> Result<(), Block> {
    Policy::SelectionOnly.check_bound_selection(session, expected, access, Some(meters), true, NOW)
}

#[test]
fn identical_facts_and_meters_are_isolated_between_active_accounts() {
    let mut first = Session::default();
    let mut second = Session::default();
    let a = first.begin();
    let b = second.begin();
    let facts = a.bind_access(approved());
    let meters = usage(&a);
    assert_eq!(check(&first, &a.clone(), &facts, &meters), Ok(()));
    assert_eq!(
        check(&first, &a, &facts, &usage(&b)),
        Err(Block::UsageUnknown)
    );
    assert_eq!(
        check(&first, &a, &b.bind_access(approved()), &meters),
        Err(Block::CoverageUnverified)
    );
    assert_eq!(
        check(&second, &a, &facts, &meters),
        Err(Block::CoverageUnverified)
    );
    assert_eq!(
        check(&second, &b, &b.bind_access(approved()), &usage(&b)),
        Ok(())
    );
}

#[test]
fn rotation_rejects_prior_evidence_and_a_pending_request_with_fresh_replacements() {
    let mut session = Session::default();
    let old = session.begin();
    let old_access = old.bind_access(approved());
    let old_usage = usage(&old);
    let new = session.begin();
    let access = new.bind_access(approved());
    let meters = usage(&new);
    assert_eq!(check(&session, &new, &access, &meters), Ok(()));
    assert_eq!(
        check(&session, &old, &access, &meters),
        Err(Block::CoverageUnverified)
    );
    assert_eq!(
        check(&session, &new, &old_access, &meters),
        Err(Block::CoverageUnverified)
    );
    assert_eq!(
        check(&session, &new, &access, &old_usage),
        Err(Block::UsageUnknown)
    );
    assert_eq!(
        check(&session, &old, &old_access, &old_usage),
        Err(Block::CoverageUnverified)
    );
}

#[test]
fn revocation_blocks_late_results_and_never_revives_evidence() {
    let mut session = Session::default();
    let prior = session.begin();
    let access = prior.bind_access(approved());
    let meters = usage(&prior);
    session.revoke();
    assert_eq!(
        check(&session, &prior, &access, &meters),
        Err(Block::CoverageUnverified)
    );
    let fresh = session.begin();
    assert!(matches!(
        prior.parse_usage(200, snapshot().to_string().as_bytes(), NOW),
        Err(Block::UsageUnknown)
    ));
    assert_eq!(
        check(
            &session,
            &fresh,
            &prior.bind_access(approved()),
            &usage(&fresh)
        ),
        Err(Block::CoverageUnverified)
    );
    assert_eq!(
        check(&session, &fresh, &fresh.bind_access(approved()), &meters),
        Err(Block::UsageUnknown)
    );
}

#[test]
fn session_match_does_not_replace_live_consent_or_policy_checks() {
    let mut session = Session::default();
    let id = session.begin();
    let access = id.bind_access(approved());
    let meters = usage(&id);
    let validate = |policy: Policy, facts, snapshot, consent, now| {
        policy.check_bound_selection(&session, &id, facts, snapshot, consent, now)
    };
    let enabled = Policy::SelectionOnly;
    assert_eq!(
        validate(Policy::default(), &access, Some(&meters), true, NOW),
        Err(Block::Disabled)
    );
    assert_eq!(
        validate(enabled, &access, Some(&meters), false, NOW),
        Err(Block::ConsentRequired)
    );
    assert_eq!(
        validate(enabled, &access, None, true, NOW),
        Err(Block::UsageUnknown)
    );
    assert_eq!(
        validate(enabled, &access, Some(&meters), true, NOW + 60_000),
        Err(Block::UsageStale)
    );
    let risk = id.bind_access(Access {
        balance_fallback: BalanceFallback::Possible,
        ..approved()
    });
    assert_eq!(
        validate(enabled, &risk, Some(&meters), true, NOW),
        Err(Block::BalanceRisk)
    );
    assert!(matches!(
        id.parse_usage(403, b"{}", NOW),
        Err(Block::CoverageUnverified)
    ));
}
