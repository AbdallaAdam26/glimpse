use glimpse::{
    consent::{Consent, Lease, Scope},
    explanation_gate, go_gate,
    providers::{
        Access, Billing, CatalogModel, Eligibility, Identity, PlanPermission, Policy,
        PreparationError, Selection, go,
    },
};
use serde_json::{Value, json};
use std::fmt::Debug;

const WORKSPACE: &str = "81";

fn grant(scope: Scope) -> (Consent, Scope) {
    let mut consent = Consent::default();
    consent.set_scope(Some(scope.clone()));
    assert!(consent.grant(consent.review().unwrap(), &scope));
    (consent, scope)
}

fn check<E: Debug + Eq>(
    scope: Scope,
    messages: &str,
    expected: E,
    prepare: impl Fn(&Consent, Lease, Selection<'_>) -> Result<Value, E>,
) {
    let (consent, scope) = grant(scope);
    let fixture: Value = serde_json::from_str(include_str!("fixtures/selection.json")).unwrap();
    let neighbor = fixture["source"].as_str().unwrap();
    let marker = ["synthetic", "placeholder", "only"].join("-");
    let header = ["-----BEGIN", "PRIVATE", "KEY-----"].join(" ");
    for (index, line) in [
        format!("const password = \"{marker}\";"),
        format!("const apiKey = '{marker}';"),
        format!("const accessToken = \"{marker}\";"),
        format!("const example = \"{header}\";"),
    ]
    .into_iter()
    .enumerate()
    {
        let buffer = format!("{line}\n{neighbor}");
        let attempt = |source: &str, from, first_line| {
            let id = format!("1-{index}-{first_line}-1");
            let selection = Selection {
                request_id: &id,
                revision: 1,
                from,
                to: from + source.encode_utf16().count() as u64,
                first_line,
                complete: true,
                source,
            };
            prepare(&consent, consent.lease(&scope).unwrap(), selection)
        };
        let Err(error) = attempt(&buffer, 0, 1) else {
            panic!("sensitive selection reached pending state");
        };
        let detail = format!("{error:?}");
        for fragment in [&line, &marker, &header, neighbor] {
            assert!(!detail.contains(fragment), "error contains selected text");
        }
        assert_eq!(error, expected);
        let body = attempt(
            &buffer[line.len() + 1..],
            line.encode_utf16().count() as u64 + 1,
            2,
        )
        .unwrap();
        assert_eq!(body[messages], json!([{"role":"user","content":neighbor}]));
    }
}

#[test]
fn chatgpt_rejects_sensitive_text_before_returning_a_request() {
    let model = "gpt-6.1-sol";
    let catalog = [CatalogModel {
        slug: model,
        visibility: "list",
    }];
    let mut authorization = explanation_gate::Authorization::default();
    authorization.begin();
    check(
        explanation_gate::scope(WORKSPACE).unwrap(),
        "input",
        explanation_gate::Error::Preparation(PreparationError::InvalidSelection),
        |consent, lease, selection| {
            let current = explanation_gate::Current {
                authorization: &authorization,
                catalog: &catalog,
                verified_workspace_id: WORKSPACE,
                consent,
                policy: Policy::ChatGptSelectionOnly,
                access: Access {
                    identity: Identity::Verified,
                    permission: PlanPermission::Granted,
                    eligibility: Eligibility::Eligible,
                    billing: Billing::IncludedOnly,
                    ..Access::default()
                },
            };
            explanation_gate::prepare(current, lease, model, selection)
                .map(|(request, _)| serde_json::from_str(request.body()).unwrap())
        },
    );
}

#[test]
fn go_rejects_sensitive_text_before_returning_a_request() {
    let now = 1_893_456_000_000;
    let mut session = go::Session::default();
    let id = session.begin();
    let access = id.bind_access(go::Access {
        model_request_allowed: true,
        coverage: go::Coverage::Covered,
        privacy: go::Privacy::Approved,
        balance_fallback: go::BalanceFallback::Prevented,
        ..go::Access::default()
    });
    let meter = json!({"status":"ok","percent":10,"resetsAt":"2030-01-02T00:00:00Z"});
    let usage = json!({"usage":{"rolling":meter,"weekly":meter,"monthly":meter}});
    let usage = id
        .parse_usage(200, usage.to_string().as_bytes(), now)
        .unwrap();
    let catalog = id
        .parse_catalog(200, include_bytes!("fixtures/go_catalog.json"), now)
        .unwrap();
    check(
        go_gate::scope(WORKSPACE).unwrap(),
        "messages",
        go_gate::Error::InvalidSelection,
        |consent, lease, selection| {
            let current = go_gate::Current {
                verified_workspace_id: WORKSPACE,
                consent,
                policy: go::Policy::SelectionOnly,
                session: &session,
                access: &access,
                usage: Some(&usage),
                catalog: Some(&catalog),
            };
            go_gate::prepare(current, &id, lease, selection, now)
                .map(|(body, _)| serde_json::from_str(&body).unwrap())
        },
    );
}
