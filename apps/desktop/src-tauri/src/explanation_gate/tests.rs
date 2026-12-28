use super::*;
use crate::providers::{Billing, Eligibility, Identity, PlanPermission};

mod candidate;

const MODEL: &str = "gpt-6.1-sol";
const WORKSPACE: &str = "42";

fn selection() -> Selection<'static> {
    Selection {
        request_id: "2-1-3-7",
        revision: 9,
        from: 6,
        to: 10,
        first_line: 2,
        complete: true,
        source: "🦀()",
    }
}

fn current(consent: &Consent) -> Current<'_> {
    Current {
        verified_workspace_id: WORKSPACE,
        consent,
        policy: Policy::ChatGptSelectionOnly,
        access: Access {
            workspace_consent: false,
            identity: Identity::Verified,
            permission: PlanPermission::Granted,
            eligibility: Eligibility::Eligible,
            billing: Billing::IncludedOnly,
        },
    }
}

fn granted(scope: Scope) -> (Consent, Lease) {
    let mut consent = Consent::default();
    consent.set_scope(Some(scope.clone()));
    assert!(consent.grant(consent.review().unwrap(), &scope));
    let lease = consent.lease(&scope).unwrap();
    (consent, lease)
}

fn start(current: Current<'_>, lease: Lease) -> Result<Pending<'static>, Error> {
    let catalog = [CatalogModel {
        slug: MODEL,
        visibility: "list",
    }];
    let (request, pending) = prepare(current, lease, MODEL, &catalog, selection())?;
    assert_eq!(request.url(), "https://api.openai.com/v1/responses");
    assert_eq!(request.method(), "POST");
    Ok(pending)
}

#[test]
fn boolean_cannot_authorize_other_scopes_or_cancelled_leases() {
    for wrong in [
        scope("43"),
        Scope::new(
            WORKSPACE,
            Provider::Claude,
            Capability::ApiOrCloud,
            DESTINATION,
        ),
        Scope::new(
            WORKSPACE,
            Provider::ChatGpt,
            Capability::DirectPlanPreview,
            "https://api.openai.com/v1/responses/",
        ),
    ] {
        let (consent, lease) = granted(wrong.unwrap());
        let mut context = current(&consent);
        context.access.workspace_consent = true;
        assert_eq!(
            start(context, lease).err(),
            Some(Error::Blocked(Block::ConsentRequired))
        );
    }
    let (consent, lease) = granted(scope(WORKSPACE).unwrap());
    lease.cancel();
    let mut context = current(&consent);
    context.access.workspace_consent = true;
    assert_eq!(
        start(context, lease).err(),
        Some(Error::Blocked(Block::ConsentRequired))
    );
}

#[test]
fn lease_does_not_override_policy_or_provider_validation() {
    let (consent, lease) = granted(scope(WORKSPACE).unwrap());
    let mut context = current(&consent);
    context.policy = Policy::default();
    assert_eq!(
        start(context, lease).err(),
        Some(Error::Blocked(Block::Disabled))
    );
    let lease = consent.lease(&scope(WORKSPACE).unwrap()).unwrap();
    assert_eq!(
        prepare(current(&consent), lease, MODEL, &[], selection()).err(),
        Some(Error::Preparation(PreparationError::UnsupportedModel))
    );
}
