use glimpse::{
    consent::Consent,
    explanation_gate::{Authorization, Current, Error, prepare, scope},
    providers::{
        Access, Billing, CatalogModel, Eligibility, Identity, PlanPermission, Policy, Selection,
    },
};
use serde_json::{Value, json};

fn response(id: &str, answer: &str) -> String {
    let part = json!({"type":"output_text","text":answer});
    let mut item = json!({"id":"msg_local","type":"message","role":"assistant","status":"in_progress","content":[]});
    let mut snapshot = json!({"id":id,"model":"gpt-6.1-sol","object":"response","status":"in_progress","output":[]});
    let mut events = vec![
        json!({"type":"response.created","response":snapshot}),
        json!({"type":"response.output_item.added","output_index":0,"item":item}),
    ];
    for (kind, payload) in [
        (
            "content_part.added",
            json!({"part":{"type":"output_text","text":""}}),
        ),
        ("output_text.delta", json!({"delta":answer})),
        ("output_text.done", json!({"text":answer})),
        ("content_part.done", json!({"part":part})),
    ] {
        let mut event = payload;
        event["type"] = json!(format!("response.{kind}"));
        event["item_id"] = item["id"].clone();
        event["output_index"] = json!(0);
        event["content_index"] = json!(0);
        events.push(event);
    }
    item["status"] = json!("completed");
    item["content"] = json!([part]);
    events.push(json!({"type":"response.output_item.done","output_index":0,"item":item}));
    snapshot["status"] = json!("completed");
    snapshot["output"] = json!([item]);
    events.push(json!({"type":"response.completed","response":snapshot}));
    let mut wire = String::new();
    for (index, mut event) in events.into_iter().enumerate() {
        event["sequence_number"] = json!(index);
        wire.push_str(&format!("data: {event}\n\n"));
    }
    wire
}

#[test]
fn only_the_latest_reviewed_selection_releases_an_explanation() {
    let fixture: Value = serde_json::from_str(include_str!("fixtures/selection.json")).unwrap();
    let source = fixture["source"].as_str().unwrap();
    let selection = |request_id| Selection {
        request_id,
        revision: 12,
        from: 20,
        to: 20 + source.encode_utf16().count() as u64,
        first_line: fixture["firstLine"].as_u64().unwrap(),
        complete: true,
        source,
    };
    let workspace = "77";
    let target = scope(workspace).unwrap();
    let mut consent = Consent::default();
    consent.set_scope(Some(target.clone()));
    assert!(consent.lease(&target).is_none());
    assert!(consent.grant(consent.review().unwrap(), &target));

    let model = "gpt-6.1-sol";
    let catalog = [CatalogModel {
        slug: model,
        visibility: "list",
    }];
    let mut authorization = Authorization::default();
    authorization.begin();
    let current = || Current {
        authorization: &authorization,
        catalog: &catalog,
        verified_workspace_id: workspace,
        consent: &consent,
        policy: Policy::ChatGptSelectionOnly,
        access: Access {
            identity: Identity::Verified,
            permission: PlanPermission::Granted,
            eligibility: Eligibility::Eligible,
            billing: Billing::IncludedOnly,
            ..Access::default()
        },
    };
    let start = |id| {
        let lease = consent.lease(&target).unwrap();
        let (request, pending) = prepare(current(), lease, model, selection(id)).unwrap();
        let body: Value = serde_json::from_str(request.body()).unwrap();
        assert_eq!(body["input"], json!([{"role":"user","content":source}]));
        assert_eq!(body["store"], false);
        assert_eq!(body["stream"], true);
        let schema = &body["text"]["format"]["schema"];
        let mut answer = fixture["answer"].clone();
        answer["requestId"] = json!(id);
        for key in ["requestId", "revision", "from", "to"] {
            assert_eq!(schema["properties"][key]["enum"], json!([answer[key]]));
        }
        (
            pending,
            response(&format!("resp_{id}"), &answer.to_string()),
        )
    };

    let latest = fixture["answer"]["requestId"].as_str().unwrap();
    let (mut earlier, delayed) = start("7-2-4-8");
    let (mut active, reply) = start(latest);
    active.push(reply.as_bytes()).unwrap();
    let accepted = active.accept(current(), selection(latest)).unwrap();
    assert_eq!(accepted, fixture["answer"].to_string());
    earlier.push(delayed.as_bytes()).unwrap();
    assert_eq!(
        earlier.accept(current(), selection(latest)),
        Err(Error::StaleSelection)
    );
}
