mod roundtrip;

use super::*;
use crate::{
    explanation_gate,
    providers::go::{Access, BalanceFallback, Coverage, Privacy},
};
use serde_json::json;

const WORKSPACE: &str = "17";
const NOW: u64 = 1_893_456_000_000;

struct Account {
    session: Session,
    id: SessionId,
    access: BoundAccess,
    usage: BoundUsage,
    catalog: BoundCatalog,
}

fn facts() -> Access {
    Access {
        workspace_consent: false,
        model_request_allowed: true,
        coverage: Coverage::Covered,
        privacy: Privacy::Approved,
        balance_fallback: BalanceFallback::Prevented,
    }
}

fn account() -> Account {
    let mut session = Session::default();
    let id = session.begin();
    Account {
        session,
        access: id.bind_access(facts()),
        usage: meters(&id),
        catalog: catalog(&id, NOW),
        id,
    }
}

fn catalog(id: &SessionId, observed: u64) -> BoundCatalog {
    id.parse_catalog(
        200,
        include_bytes!("../../tests/fixtures/go_catalog.json"),
        observed,
    )
    .unwrap()
}

fn meters(id: &SessionId) -> BoundUsage {
    let meter = json!({"status":"ok","percent":20,"resetsAt":"2030-01-02T00:00:00Z"});
    let body = json!({"usage":{"rolling":meter,"weekly":meter,"monthly":meter}});
    id.parse_usage(200, body.to_string().as_bytes(), NOW)
        .unwrap()
}

fn grant(consent: &mut Consent, target: Scope) -> Lease {
    consent.set_scope(Some(target.clone()));
    assert!(consent.grant(consent.review().unwrap(), &target));
    consent.lease(&target).unwrap()
}

fn current<'a>(consent: &'a Consent, account: &'a Account) -> Current<'a> {
    Current {
        verified_workspace_id: WORKSPACE,
        consent,
        policy: Policy::SelectionOnly,
        session: &account.session,
        access: &account.access,
        usage: Some(&account.usage),
        catalog: Some(&account.catalog),
    }
}

#[test]
fn only_the_current_generation_can_supply_consent() {
    let mut consent = Consent::default();
    let account = account();
    let target = Scope::new(
        WORKSPACE,
        Provider::OpenCodeGo,
        Capability::GoPlanPreview,
        "https://opencode.ai/inference/go/anthropic/v1/messages",
    )
    .unwrap();
    let lease = grant(&mut consent, target.clone());
    assert_eq!(
        current(&consent, &account).check_selection(&account.id, &lease, NOW),
        Ok(())
    );
    consent.revoke();
    let fresh = grant(&mut consent, target);
    let mut stale = current(&consent, &account);
    let forged = account.id.bind_access(Access {
        workspace_consent: true,
        ..facts()
    });
    stale.access = &forged;
    assert_eq!(
        stale.check_selection(&account.id, &lease, NOW),
        Err(Error::Blocked(Block::ConsentRequired))
    );
    assert_eq!(
        current(&consent, &account).check_selection(&account.id, &fresh, NOW),
        Ok(())
    );
    fresh.cancel();
    assert_eq!(
        current(&consent, &account).check_selection(&account.id, &fresh, NOW),
        Err(Error::Blocked(Block::ConsentRequired))
    );
}

#[test]
fn caller_flag_cannot_substitute_for_workspace_provider_or_destination() {
    let account = account();
    for target in [
        scope("18"),
        explanation_gate::scope(WORKSPACE),
        Scope::new(
            WORKSPACE,
            Provider::OpenCodeGo,
            Capability::GoPlanPreview,
            "https://opencode.ai/inference/go/anthropic/v1/messages/",
        ),
    ] {
        let mut consent = Consent::default();
        let lease = grant(&mut consent, target.unwrap());
        let mut check = current(&consent, &account);
        let forged = account.id.bind_access(Access {
            workspace_consent: true,
            ..facts()
        });
        check.access = &forged;
        assert_eq!(
            check.check_selection(&account.id, &lease, NOW),
            Err(Error::Blocked(Block::ConsentRequired))
        );
    }
}

#[test]
fn consent_cannot_override_disabled_policy_missing_access_or_balance_risk() {
    let mut consent = Consent::default();
    let lease = grant(&mut consent, scope(WORKSPACE).unwrap());
    let account = account();
    let mut disabled = current(&consent, &account);
    disabled.policy = Policy::default();
    assert_eq!(
        disabled.check_selection(&account.id, &lease, NOW),
        Err(Error::Blocked(Block::Disabled))
    );
    let mut missing = current(&consent, &account);
    let absent = account.id.bind_access(Access::default());
    missing.access = &absent;
    assert_eq!(
        missing.check_selection(&account.id, &lease, NOW),
        Err(Error::Blocked(Block::PermissionRequired))
    );
    for risk in [BalanceFallback::Unknown, BalanceFallback::Possible] {
        let mut check = current(&consent, &account);
        let risky = account.id.bind_access(Access {
            balance_fallback: risk,
            ..facts()
        });
        check.access = &risky;
        assert_eq!(
            check.check_selection(&account.id, &lease, NOW),
            Err(Error::Blocked(Block::BalanceRisk))
        );
    }
}

#[test]
fn usage_must_still_be_fresh_when_rechecked() {
    let mut consent = Consent::default();
    let lease = grant(&mut consent, scope(WORKSPACE).unwrap());
    let account = account();
    let mut missing = current(&consent, &account);
    missing.usage = None;
    assert_eq!(
        missing.check_selection(&account.id, &lease, NOW),
        Err(Error::Blocked(Block::UsageUnknown))
    );
    assert_eq!(
        current(&consent, &account).check_selection(&account.id, &lease, NOW + 59_999),
        Ok(())
    );
    assert_eq!(
        current(&consent, &account).check_selection(&account.id, &lease, NOW + 60_000),
        Err(Error::Blocked(Block::UsageStale))
    );
}
