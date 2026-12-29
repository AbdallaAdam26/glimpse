use super::*;

mod evidence;
mod go;
mod preparation;
mod streaming;

fn included() -> Access {
    Access {
        workspace_consent: true,
        identity: Identity::Verified,
        permission: PlanPermission::from_granted_scopes(
            "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct",
        ),
        eligibility: Eligibility::Eligible,
        billing: Billing::IncludedOnly,
    }
}

fn check(access: Access) -> Result<ResponsesRequirements, Block> {
    Policy::ChatGptSelectionOnly.preflight_selection(Provider::ChatGpt, access)
}

#[test]
fn opt_in_and_workspace_consent_are_independent() {
    assert_eq!(
        Policy::default().preflight_selection(Provider::ChatGpt, included()),
        Err(Block::Disabled)
    );
    assert_eq!(check(Access::default()), Err(Block::ConsentRequired));
    assert_eq!(
        check(Access {
            workspace_consent: false,
            ..included()
        }),
        Err(Block::ConsentRequired)
    );
}

#[test]
fn go_is_disabled_and_never_uses_chatgpt_permission() {
    assert_eq!(Provider::OpenCodeGo.capability(), Capability::GoPlanPreview);
    assert_eq!(Policy::default(), Policy::Disabled);
    assert_eq!(
        Policy::default().preflight_selection(Provider::OpenCodeGo, included()),
        Err(Block::Disabled)
    );
    assert_eq!(
        Policy::ChatGptSelectionOnly.preflight_selection(Provider::OpenCodeGo, included()),
        Err(Block::UnsupportedProvider)
    );
}

#[test]
fn chatgpt_access_cannot_enable_other_providers() {
    assert_eq!(Provider::Claude.capability(), Capability::ApiOrCloud);
    assert_eq!(Provider::OpenCode.capability(), Capability::ConfiguredAcp);
    for provider in [Provider::Claude, Provider::OpenCode] {
        assert_eq!(
            Policy::ChatGptSelectionOnly.preflight_selection(provider, included()),
            Err(Block::UnsupportedProvider)
        );
    }
}

#[test]
fn verified_identity_and_near_matches_do_not_grant_plan_permission() {
    for scopes in [
        "openid profile email",
        "resource.invoke offline_access",
        "chatgpt.tokens.use.direct.extra",
        "xchatgpt.tokens.use.direct",
        "ChatGPT.tokens.use.direct",
    ] {
        let permission = PlanPermission::from_granted_scopes(scopes);
        assert_eq!(permission, PlanPermission::Missing);
        assert_eq!(
            check(Access {
                permission,
                ..included()
            }),
            Err(Block::PermissionRequired)
        );
    }
}

#[test]
fn missing_or_malformed_scope_data_fails_closed() {
    for scopes in [
        "",
        "openid\tchatgpt.tokens.use.direct",
        "chatgpt.tokens.use.direct\n",
        "openid  chatgpt.tokens.use.direct",
        "chatgpt.tokens.use.direct \"bad\"",
    ] {
        let permission = PlanPermission::from_granted_scopes(scopes);
        assert_eq!(permission, PlanPermission::Unknown);
        assert_eq!(
            check(Access {
                permission,
                ..included()
            }),
            Err(Block::PermissionRequired)
        );
    }
}

#[test]
fn valid_grant_requires_a_current_identity() {
    assert_eq!(
        check(Access {
            identity: Identity::default(),
            ..included()
        }),
        Err(Block::UnverifiedIdentity)
    );
}

#[test]
fn revocation_blocks_either_half_of_the_grant() {
    assert_eq!(
        check(Access {
            identity: Identity::Revoked,
            ..included()
        }),
        Err(Block::Revoked)
    );
    assert_eq!(
        check(Access {
            permission: PlanPermission::Revoked,
            ..included()
        }),
        Err(Block::Revoked)
    );
}

#[test]
fn unknown_ineligible_or_exhausted_access_stops_here() {
    for (eligibility, reason) in [
        (Eligibility::default(), Block::EligibilityUnknown),
        (Eligibility::Ineligible, Block::Ineligible),
        (Eligibility::LimitReached, Block::LimitReached),
    ] {
        assert_eq!(
            check(Access {
                eligibility,
                ..included()
            }),
            Err(reason)
        );
    }
}

#[test]
fn no_chargeable_or_uncertain_billing_path() {
    for billing in [
        Billing::default(),
        Billing::CreditsPossible,
        Billing::MeteredApi,
    ] {
        assert_eq!(
            check(Access {
                billing,
                ..included()
            }),
            Err(Block::BillingNotIncluded)
        );
    }
}

#[test]
fn structured_failures_never_restore_eligibility() {
    for (code, reason) in [
        ("subscription_sharing_user_not_eligible", Block::Ineligible),
        (
            "subscription_sharing_usage_limit_exceeded",
            Block::LimitReached,
        ),
        (
            "subscription_sharing_usage_unavailable",
            Block::EligibilityUnknown,
        ),
        (
            "subscription_sharing_invalid_user",
            Block::EligibilityUnknown,
        ),
        ("", Block::EligibilityUnknown),
    ] {
        let eligibility = Eligibility::from_chatgpt_failure(code);
        assert_eq!(
            check(Access {
                eligibility,
                ..included()
            }),
            Err(reason)
        );
    }
}
