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

fn flagged_examples(marker: &str, header: &str) -> Vec<String> {
    let mut examples = vec![format!("const example = \"{header}\";")];
    for assignment in [
        "const password =",
        "const apiKey =",
        "const accessToken =",
        "const refreshToken =",
        "REFRESH_TOKEN =",
        "'Refresh-Token':",
        "const clientSecret =",
        "CLIENT_SECRET =",
        "'Client-Secret':",
        "headers.aUtHoRiZaTiOn =",
        "'PROXY-authorization':",
        r#""x-Api-KEY":"#,
    ] {
        for quote in ['\'', '"', '`'] {
            let open = format!("{assignment} {quote}{marker}");
            examples.push(format!("{open}{quote};"));
            examples.push(open);
        }
        examples.push(format!("{assignment} `\n{marker}\n`;"));
        examples.push(format!("{assignment} '$fixture"));
    }
    examples.extend([
        format!(r#"Authorization: "Bearer {marker}""#),
        format!("'Proxy-Authorization': 'Basic {marker}'"),
        "Authorization: `Bearer ${fixture.value}`".into(),
        "'Proxy-Authorization': `Basic ${fixture.value}`".into(),
        "'X-API-Key': `prefix-${fixture.value}`".into(),
    ]);
    examples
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
    for (index, line) in flagged_examples(&marker, &header).into_iter().enumerate() {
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
            panic!("sensitive selection {index} reached pending state");
        };
        let detail = format!("{error:?}");
        for fragment in [
            &line,
            &marker,
            &header,
            "$fixture",
            "${fixture.value}",
            neighbor,
        ] {
            assert!(!detail.contains(fragment), "error contains selected text");
        }
        assert_eq!(error, expected);
        let body = attempt(
            &buffer[line.len() + 1..],
            line.encode_utf16().count() as u64 + 1,
            line.lines().count() as u64 + 1,
        )
        .unwrap();
        assert_eq!(body[messages], json!([{"role":"user","content":neighbor}]));
        let serialized = body.to_string();
        for fragment in [&marker, &header, "$fixture", "${fixture.value}"] {
            assert!(
                !serialized.contains(fragment),
                "neighbor request leaked excluded text"
            );
        }
    }

    let clean = [
        "refreshToken = ''; CLIENT_SECRET = '  '",
        "refresh_token = '$fixture'; clientSecret = `${fixture.value}`",
        "token = 'fixture'; secret = 'fixture'",
        "my_refresh_token = 'fixture'; clientSecretHint = 'fixture'",
        "Authorization: ''; 'Proxy-Authorization': '  '; 'X-API-Key': ``",
        "Authorization: `${fixture.value}`; 'Proxy-Authorization': '$fixture'; 'X-API-Key': '$fixture.value'",
        "proxyAuthorization = 'fixture'; proxy_authorization = 'fixture'",
        "xApiKey = 'fixture'; X_API_KEY = 'fixture'; 'X-ApiKey': 'fixture'",
        "authorizationHint = 'fixture'; 'Other-Authorization': 'fixture'",
        "'Not-Proxy-Authorization': 'fixture'; 'X-API-Key-Id': 'fixture'",
    ]
    .join("\n");
    let selection = Selection {
        request_id: "2-1-1-1",
        revision: 1,
        from: 0,
        to: clean.encode_utf16().count() as u64,
        first_line: 1,
        complete: true,
        source: &clean,
    };
    let body = prepare(&consent, consent.lease(&scope).unwrap(), selection).unwrap();
    assert_eq!(body[messages], json!([{"role":"user","content":clean}]));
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
