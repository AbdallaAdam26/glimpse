use super::*;

fn authorized() -> Consent {
    let mut consent = Consent::default();
    grant(&mut consent, scope(WORKSPACE).unwrap());
    consent
}

fn finish(pending: Pending<'_>, current: Current<'_>, fixture: &Value) -> Result<String, Error> {
    pending.accept(
        current,
        selection(fixture),
        NOW + 1,
        200,
        &message(&fixture["answer"]),
    )
}

#[test]
fn another_active_account_cannot_supply_access_or_replace_the_session() {
    let consent = authorized();
    let fixture = fixture();
    let original = account();
    let other = account();
    let lease = consent.lease(&scope(WORKSPACE).unwrap()).unwrap();
    let mut mixed = current(&consent, &original);
    mixed.access = &other.access;
    assert_eq!(
        prepare(mixed, &original.id, lease, selection(&fixture), NOW).err(),
        Some(Error::Blocked(Block::CoverageUnverified))
    );
    let pending = start(&fixture, &consent, &original);
    assert_eq!(
        finish(pending, current(&consent, &other), &fixture),
        Err(Error::Blocked(Block::CoverageUnverified))
    );
}

#[test]
fn revocation_blocks_a_completed_answer_even_with_the_original_facts() {
    let consent = authorized();
    let fixture = fixture();
    let mut original = account();
    let pending = start(&fixture, &consent, &original);
    original.session.revoke();
    assert_eq!(
        finish(pending, current(&consent, &original), &fixture),
        Err(Error::Blocked(Block::CoverageUnverified))
    );
}

#[test]
fn replacing_both_access_and_usage_cannot_reauthorize_a_pending_request() {
    let consent = authorized();
    let fixture = fixture();
    let mut original = account();
    let pending = start(&fixture, &consent, &original);
    original.id = original.session.begin();
    original.access = original.id.bind_access(facts());
    original.usage = meters(&original.id);
    original.catalog = catalog(&original.id, NOW);
    assert_eq!(
        finish(pending, current(&consent, &original), &fixture),
        Err(Error::Blocked(Block::CoverageUnverified))
    );
}

#[test]
fn late_usage_is_rejected_at_preparation_and_acceptance() {
    let consent = authorized();
    let fixture = fixture();
    let mut active = account();
    active.id = active.session.begin();
    active.access = active.id.bind_access(facts());
    active.catalog = catalog(&active.id, NOW);
    let lease = consent.lease(&scope(WORKSPACE).unwrap()).unwrap();
    assert_eq!(
        prepare(
            current(&consent, &active),
            &active.id,
            lease,
            selection(&fixture),
            NOW
        )
        .err(),
        Some(Error::Blocked(Block::UsageUnknown))
    );
    let late = std::mem::replace(&mut active.usage, meters(&active.id));
    let pending = start(&fixture, &consent, &active);
    let mut mixed = current(&consent, &active);
    mixed.usage = Some(&late);
    assert_eq!(
        finish(pending, mixed, &fixture),
        Err(Error::Blocked(Block::UsageUnknown))
    );
    let fresh = start(&fixture, &consent, &active);
    active.usage = meters(&active.id);
    assert!(finish(fresh, current(&consent, &active), &fixture).is_ok());
}

#[test]
fn revoked_dispatch_never_invokes_sender_even_after_regrant() {
    let fixture = fixture();
    let account = account();
    for regrant in [false, true] {
        let mut consent = authorized();
        let dispatch = start(&fixture, &consent, &account)
            .authorize(current(&consent, &account), &selection(&fixture), NOW)
            .unwrap();
        consent.revoke();
        if regrant {
            grant(&mut consent, scope(WORKSPACE).unwrap());
        }
        let mut calls = 0;
        let result = dispatch.send_with(&Default::default(), |_, _, _| {
            calls += 1;
            Ok::<_, ()>((200, message(&fixture["answer"])))
        });
        assert_eq!(calls, 0);
        assert_eq!(result.err(), Some(TransportFailure::Cancelled));
    }
}
