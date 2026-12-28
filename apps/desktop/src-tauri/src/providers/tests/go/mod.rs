use super::super::{Provider, go::*};
use serde_json::{Value, json};

mod catalog;
mod message;
mod meters;
mod request;
mod session;

const NOW: u64 = 1_709_164_800_000;

fn snapshot() -> Value {
    json!({"usage":{
        "rolling":{"status":"ok","percent":0,"resetsAt":"2024-02-29T05:00:00.000Z"},
        "weekly":{"status":"ok","percent":99,"resetsAt":"2024-03-04T00:00:00Z"},
        "monthly":{"status":"ok","percent":50,"resetsAt":"2024-03-15T12:30:00.000Z"}
    }})
}

fn parse(body: &Value) -> Result<Usage, Block> {
    Usage::parse(200, body.to_string().as_bytes(), NOW)
}

fn approved() -> Access {
    Access {
        workspace_consent: true,
        model_request_allowed: true,
        coverage: Coverage::Covered,
        privacy: Privacy::Approved,
        balance_fallback: BalanceFallback::Prevented,
    }
}

fn check(access: Access, usage: Option<&Usage>, now: u64) -> Result<(), Block> {
    Policy::SelectionOnly.check_selection(Provider::OpenCodeGo, access, usage, now)
}

#[test]
fn preview_is_disabled_and_exclusive_to_go() {
    let usage = parse(&snapshot()).unwrap();
    assert_eq!(Policy::default(), Policy::Disabled);
    assert_eq!(
        Policy::default().check_selection(Provider::OpenCodeGo, approved(), Some(&usage), NOW),
        Err(Block::Disabled)
    );
    for provider in [Provider::ChatGpt, Provider::OpenCode, Provider::Claude] {
        assert_eq!(
            Policy::SelectionOnly.check_selection(provider, approved(), Some(&usage), NOW),
            Err(Block::WrongProvider)
        );
    }
    assert_eq!(check(approved(), Some(&usage), NOW), Ok(()));
}

#[test]
fn meters_cannot_grant_workspace_consent_or_model_permission() {
    let usage = parse(&snapshot()).unwrap();
    assert_eq!(
        check(Access::default(), Some(&usage), NOW),
        Err(Block::ConsentRequired)
    );
    assert_eq!(
        check(
            Access {
                workspace_consent: false,
                ..approved()
            },
            Some(&usage),
            NOW
        ),
        Err(Block::ConsentRequired)
    );
    assert_eq!(
        check(
            Access {
                model_request_allowed: false,
                ..approved()
            },
            Some(&usage),
            NOW
        ),
        Err(Block::PermissionRequired)
    );
}

#[test]
fn every_policy_fact_must_be_independently_confirmed() {
    let usage = parse(&snapshot()).unwrap();
    for coverage in [Coverage::default(), Coverage::Excluded] {
        assert_eq!(
            check(
                Access {
                    coverage,
                    ..approved()
                },
                Some(&usage),
                NOW
            ),
            Err(Block::CoverageUnverified)
        );
    }
    for privacy in [Privacy::default(), Privacy::Denied] {
        assert_eq!(
            check(
                Access {
                    privacy,
                    ..approved()
                },
                Some(&usage),
                NOW
            ),
            Err(Block::PrivacyUnverified)
        );
    }
    for balance_fallback in [BalanceFallback::default(), BalanceFallback::Possible] {
        assert_eq!(
            check(
                Access {
                    balance_fallback,
                    ..approved()
                },
                Some(&usage),
                NOW
            ),
            Err(Block::BalanceRisk)
        );
    }
}
