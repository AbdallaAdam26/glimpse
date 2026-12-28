mod roundtrip;

use super::*;
use crate::{
    explanation_gate,
    providers::go::{BalanceFallback, Coverage, Privacy},
};
use serde_json::json;

const WORKSPACE: &str = "17";
const NOW: u64 = 1_893_456_000_000;

fn usage() -> Usage {
    let meter = json!({"status":"ok","percent":20,"resetsAt":"2030-01-02T00:00:00Z"});
    let body = json!({"usage":{"rolling":meter,"weekly":meter,"monthly":meter}});
    Usage::parse(200, body.to_string().as_bytes(), NOW).unwrap()
}

fn grant(consent: &mut Consent, target: Scope) -> Lease {
    consent.set_scope(Some(target.clone()));
    assert!(consent.grant(consent.review().unwrap(), &target));
    consent.lease(&target).unwrap()
}

fn current<'a>(consent: &'a Consent, usage: &'a Usage) -> Current<'a> {
    Current {
        verified_workspace_id: WORKSPACE,
        consent,
        policy: Policy::SelectionOnly,
        access: Access {
            workspace_consent: false,
            model_request_allowed: true,
            coverage: Coverage::Covered,
            privacy: Privacy::Approved,
            balance_fallback: BalanceFallback::Prevented,
        },
        usage: Some(usage),
    }
}

#[test]
fn only_the_current_generation_can_supply_consent() {
    let mut consent = Consent::default();
    let usage = usage();
    let target = Scope::new(
        WORKSPACE,
        Provider::OpenCodeGo,
        Capability::GoPlanPreview,
        "https://opencode.ai/inference/go/anthropic/v1/messages",
    )
    .unwrap();
    let lease = grant(&mut consent, target.clone());
    assert_eq!(
        current(&consent, &usage).check_selection(&lease, NOW),
        Ok(())
    );
    consent.revoke();
    let fresh = grant(&mut consent, target);
    let mut stale = current(&consent, &usage);
    stale.access.workspace_consent = true;
    assert_eq!(
        stale.check_selection(&lease, NOW),
        Err(Block::ConsentRequired)
    );
    assert_eq!(
        current(&consent, &usage).check_selection(&fresh, NOW),
        Ok(())
    );
    fresh.cancel();
    assert_eq!(
        current(&consent, &usage).check_selection(&fresh, NOW),
        Err(Block::ConsentRequired)
    );
}

#[test]
fn caller_flag_cannot_substitute_for_workspace_provider_or_destination() {
    let usage = usage();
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
        let mut check = current(&consent, &usage);
        check.access.workspace_consent = true;
        assert_eq!(
            check.check_selection(&lease, NOW),
            Err(Block::ConsentRequired)
        );
    }
}

#[test]
fn consent_cannot_override_disabled_policy_missing_access_or_balance_risk() {
    let mut consent = Consent::default();
    let lease = grant(&mut consent, scope(WORKSPACE).unwrap());
    let usage = usage();
    let mut disabled = current(&consent, &usage);
    disabled.policy = Policy::default();
    assert_eq!(disabled.check_selection(&lease, NOW), Err(Block::Disabled));
    let mut missing = current(&consent, &usage);
    missing.access = Access::default();
    assert_eq!(
        missing.check_selection(&lease, NOW),
        Err(Block::PermissionRequired)
    );
    for risk in [BalanceFallback::Unknown, BalanceFallback::Possible] {
        let mut check = current(&consent, &usage);
        check.access.balance_fallback = risk;
        assert_eq!(check.check_selection(&lease, NOW), Err(Block::BalanceRisk));
    }
}

#[test]
fn usage_must_still_be_fresh_when_rechecked() {
    let mut consent = Consent::default();
    let lease = grant(&mut consent, scope(WORKSPACE).unwrap());
    let usage = usage();
    let mut missing = current(&consent, &usage);
    missing.usage = None;
    assert_eq!(
        missing.check_selection(&lease, NOW),
        Err(Block::UsageUnknown)
    );
    assert_eq!(
        current(&consent, &usage).check_selection(&lease, NOW + 59_999),
        Ok(())
    );
    assert_eq!(
        current(&consent, &usage).check_selection(&lease, NOW + 60_000),
        Err(Block::UsageStale)
    );
}
