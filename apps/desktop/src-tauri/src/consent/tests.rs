use super::*;

const DESTINATION: &str = "https://example.invalid/selection";

fn scope() -> Scope {
    Scope::new(
        "7",
        Provider::ChatGpt,
        Capability::DirectPlanPreview,
        DESTINATION,
    )
    .unwrap()
}

fn approved() -> Consent {
    let mut consent = Consent::default();
    consent.set_scope(Some(scope()));
    assert!(consent.grant(consent.review().unwrap(), &scope()));
    consent
}

#[test]
fn default_and_dismissed_review_deny_access() {
    let mut consent = Consent::default();
    assert!(consent.review().is_none());
    assert!(consent.lease(&scope()).is_none());
    consent.set_scope(Some(scope()));
    drop(consent.review().unwrap());
    assert!(consent.lease(&scope()).is_none());
    assert!(consent.grant(consent.review().unwrap(), &scope()));
    let lease = consent.lease(&scope()).unwrap();
    consent.set_scope(Some(scope()));
    assert!(consent.valid(&lease, &scope()));
}

#[test]
fn rejects_invalid_scope_and_mismatched_capability() {
    for (id, destination) in [("", DESTINATION), ("7", ""), ("7", " x"), ("7", "x\ny")] {
        assert!(
            Scope::new(
                id,
                Provider::ChatGpt,
                Capability::DirectPlanPreview,
                destination
            )
            .is_none()
        );
    }
    assert!(Scope::new("7", Provider::ChatGpt, Capability::ApiOrCloud, DESTINATION).is_none());
}

#[test]
fn checks_current_grant_provider_capability_and_exact_destination() {
    let mut consent = approved();
    let lease = consent.lease(&scope()).unwrap();
    for other in [
        Scope::new(
            "8",
            Provider::ChatGpt,
            Capability::DirectPlanPreview,
            DESTINATION,
        ),
        Scope::new("7", Provider::Claude, Capability::ApiOrCloud, DESTINATION),
        Scope::new(
            "7",
            Provider::ChatGpt,
            Capability::DirectPlanPreview,
            "https://example.invalid/selection/",
        ),
    ] {
        let other = other.unwrap();
        assert!(!consent.grant(consent.review().unwrap(), &other));
        assert!(consent.lease(&other).is_none());
        assert!(!consent.valid(&lease, &other));
    }
}

#[test]
fn cancellation_is_per_request() {
    let consent = approved();
    let cancelled = consent.lease(&scope()).unwrap();
    let pending = consent.lease(&scope()).unwrap();
    cancelled.cancel();
    assert!(!consent.valid(&cancelled, &scope()));
    assert!(consent.valid(&pending, &scope()));
}

#[test]
fn revocation_and_regrant_never_restore_old_leases_or_pending_reviews() {
    let mut consent = approved();
    let lease = consent.lease(&scope()).unwrap();
    let review = consent.review().unwrap();
    assert!(!approved().valid(&lease, &scope()));
    consent.revoke();
    assert!(!consent.valid(&lease, &scope()));
    consent.set_scope(Some(scope()));
    assert!(!consent.grant(review, &scope()));
    assert!(consent.lease(&scope()).is_none());
    assert!(consent.grant(consent.review().unwrap(), &scope()));
    assert!(!consent.valid(&lease, &scope()));
    assert!(consent.valid(&consent.lease(&scope()).unwrap(), &scope()));
}

#[test]
fn switching_away_and_back_invalidates_prior_work() {
    let mut consent = approved();
    let lease = consent.lease(&scope()).unwrap();
    let review = consent.review().unwrap();
    consent.set_scope(Scope::new(
        "8",
        Provider::ChatGpt,
        Capability::DirectPlanPreview,
        DESTINATION,
    ));
    assert!(consent.lease(&scope()).is_none());
    consent.set_scope(Some(scope()));
    assert!(!consent.grant(review, &scope()));
    assert!(consent.grant(consent.review().unwrap(), &scope()));
    assert!(!consent.valid(&lease, &scope()));
    consent.set_scope(None);
    assert!(consent.review().is_none());
}

#[test]
fn only_one_review_can_grant_a_generation() {
    let mut consent = approved();
    let old = consent.lease(&scope()).unwrap();
    let first = consent.review().unwrap();
    let second = consent.review().unwrap();
    assert!(consent.grant(first, &scope()));
    assert!(!consent.grant(second, &scope()));
    assert!(!consent.valid(&old, &scope()));
}
