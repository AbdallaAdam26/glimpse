mod local_cli;
mod races;

use super::*;
use crate::go_request::{Account, Approval, Connection, ipc::Connect};
use std::sync::atomic::AtomicBool;

fn evidence(
    account: &Account,
    _: &AtomicBool,
) -> Result<(go::BoundCatalog, go::BoundUsage), &'static str> {
    Ok(bound_evidence(&account.expected))
}

fn connect_input(attempt: &str, ack: bool) -> Connect {
    serde_json::from_value(json!({"attemptId":attempt,"key":"fixture","billingAcknowledged":ack}))
        .unwrap()
}

fn connect(connection: &Connection) -> String {
    let (job, key) = connect_input(&connection.reserve(None).unwrap(), true)
        .begin(connection)
        .unwrap();
    let status = json!(job.connect(key, evidence).unwrap());
    let id = status["sessionId"].as_str().unwrap();
    assert_eq!(status, json!({"connected":true,"sessionId":id}));
    assert_eq!(status, json!(connection.status().unwrap()));
    id.to_owned()
}

fn payload(f: &Fixture, id: &str) -> Value {
    let s = f.selection();
    json!({"sessionId":id,"id":f.id,"path":f.path,"relativePath":FILE,"approved":true,"privacyApproved":true,
        "selection":{"requestId":s.request_id,"from":s.from,"to":s.to,"revision":s.revision,
        "firstLine":s.first_line,"complete":true,"source":s.source}})
}

fn reserve(c: &Connection, mut input: Value) -> Result<Approval, &'static str> {
    let session = input["sessionId"].as_str().unwrap();
    let request = input["selection"]["requestId"].as_str().unwrap();
    input["attemptId"] = json!(c.reserve(Some((session, request)))?);
    serde_json::from_value(input).map_err(|_| "invalid_selection")
}

fn execute(
    f: &Fixture,
    c: &Connection,
    input: Value,
    send: impl FnOnce(&str) -> (u16, Value),
) -> Result<String, &'static str> {
    let approval = reserve(c, input)?;
    let job = approval.begin(c)?;
    approval.run(
        &job,
        &f.workspace,
        &f.files,
        || NOW,
        evidence,
        |dispatch, flag, _| {
            dispatch.send_with(flag, |_, body, _| {
                let (code, response) = send(body);
                Ok::<_, ()>((code, response.to_string().into_bytes()))
            })
        },
    )
}

#[test]
fn acknowledgement_and_disconnect_bind_the_session() {
    let c = Connection::default();
    let offline = json!({"connected":false,"sessionId":null});
    assert_eq!(json!(c.status().unwrap()), offline);
    assert_eq!(
        connect_input(&c.reserve(None).unwrap(), false)
            .begin(&c)
            .err(),
        Some("approval_required")
    );
    let (job, key) = connect_input(&c.reserve(None).unwrap(), true)
        .begin(&c)
        .unwrap();
    let result = job.connect(key, |account, flag| {
        c.disconnect(None);
        assert!(flag.load(Ordering::Acquire));
        evidence(account, flag)
    });
    assert_eq!(result.err(), Some("cancelled"));
    assert_eq!(json!(c.status().unwrap()), offline);
    let first = connect(&c);
    assert_eq!(c.reserve(None).err(), Some("busy"));
    c.disconnect(None);
    let second = connect(&c);
    assert_ne!(first, second);
    let f = Fixture::new();
    assert_eq!(
        execute(&f, &c, payload(&f, &first), |_| panic!()),
        Err("disconnected")
    );
}

#[test]
fn reviewed_message_is_exact_and_consent_expires_on_completion() {
    let c = Connection::default();
    let f = Fixture::new();
    let input = payload(&f, &connect(&c));
    let result = execute(&f, &c, input.clone(), |body| {
        assert!(f.workspace.current.try_write().is_ok());
        assert!(f.files.try_lock().is_ok());
        assert_eq!(body, go::prepare_body(&f.selection()).unwrap());
        assert_eq!(execute(&f, &c, input.clone(), |_| panic!()), Err("busy"));
        c.cancel("unrelated");
        (200, f.response())
    });
    assert_eq!(result, Ok(f.sample["answer"].to_string()));
    let approval = reserve(&c, input).unwrap();
    let job = approval.begin(&c).unwrap();
    let account = job.account.as_ref().unwrap();
    assert!(account.state.lock().unwrap().consent.review().is_none());
}

#[test]
fn malformed_sensitive_or_changed_selections_do_not_dispatch() {
    let c = Connection::default();
    let f = Fixture::new();
    let mut input = payload(&f, &connect(&c));
    input["approved"] = json!(false);
    assert_eq!(
        execute(&f, &c, input.clone(), |_| panic!()),
        Err("approval_required")
    );
    input["approved"] = json!(true);
    let mut extra = input.clone();
    extra["selection"]["model"] = json!("other");
    assert_eq!(reserve(&c, extra).err(), Some("invalid_selection"));
    let mut sensitive = input.clone();
    sensitive["selection"]["source"] = json!(
        f.selection()
            .source
            .replace("return name.trim();", "password='fixture';")
    );
    assert_eq!(
        execute(&f, &c, sensitive, |_| panic!()),
        Err("invalid_selection")
    );
    fs::write(&f.path, "changed").unwrap();
    assert_eq!(execute(&f, &c, input, |_| panic!()), Err("stale"));
}

#[test]
fn malformed_connection_data_never_reaches_account_checks() {
    let c = Connection::default();
    for key in ["", "fixture\n", &"a".repeat(4097)] {
        let input: Connect = serde_json::from_value(
            json!({"attemptId":c.reserve(None).unwrap(),"key":key,"billingAcknowledged":true}),
        )
        .unwrap();
        let (job, key) = input.begin(&c).unwrap();
        assert_eq!(job.connect(key, |_, _| panic!()).err(), Some("invalid_key"));
    }
    for input in [
        json!({"attemptId":"fixture","key":"fixture"}),
        json!({"attemptId":"fixture","key":"fixture","billingAcknowledged":true,"url":"fixture"}),
    ] {
        assert!(serde_json::from_value::<Connect>(input).is_err());
    }
}

fn policy_with_consent(account: &Account) -> Result<(), go::Block> {
    let state = account.state.lock().unwrap();
    state.policy.check_bound_selection(
        &state.session,
        &account.expected,
        &state.access,
        state.usage.as_ref(),
        true,
        NOW,
    )
}

#[test]
fn key_alone_cannot_bind_model_access_and_failed_metadata_leaves_no_session() {
    let c = Connection::default();
    let (job, key) = connect_input(&c.reserve(None).unwrap(), true)
        .begin(&c)
        .unwrap();
    let result = job.connect(key, |account, _| {
        assert_eq!(
            policy_with_consent(account),
            Err(go::Block::PermissionRequired)
        );
        Err("unavailable")
    });
    assert_eq!(result.err(), Some("unavailable"));
    assert_eq!(json!(c.status().unwrap())["connected"], false);
}

#[test]
fn connection_and_completed_or_failed_jobs_do_not_authorize_privacy() {
    let c = Connection::default();
    let f = Fixture::new();
    let input = payload(&f, &connect(&c));
    let approval = reserve(&c, input.clone()).unwrap();
    let job = approval.begin(&c).unwrap();
    let account = job.account.clone().unwrap();
    let denied = Err(go::Block::PrivacyUnverified);
    assert_eq!(policy_with_consent(&account), denied);
    drop(job);
    for code in [200, 429] {
        let result = execute(&f, &c, input.clone(), |_| {
            assert_eq!(policy_with_consent(&account), Ok(()));
            (code, f.response())
        });
        if code == 200 {
            assert_eq!(result, Ok(f.sample["answer"].to_string()));
            assert_eq!(policy_with_consent(&account), denied);
        } else {
            assert_eq!(result, Err("limit"));
            assert_eq!(
                policy_with_consent(&account),
                Err(go::Block::PermissionRequired)
            );
            assert!(account.state.lock().unwrap().usage.is_none());
            assert!(account.state.lock().unwrap().consent.review().is_none());
        }
    }
    assert_eq!(
        execute(&f, &c, input, |_| {
            c.cancel(f.selection().request_id);
            (200, f.response())
        }),
        Err("cancelled")
    );
    assert_eq!(policy_with_consent(&account), denied);
    c.disconnect(None);
    assert_eq!(
        policy_with_consent(&account),
        Err(go::Block::CoverageUnverified)
    );
}
