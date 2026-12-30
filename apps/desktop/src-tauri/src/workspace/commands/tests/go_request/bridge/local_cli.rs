use super::*;
use crate::go_request::cli::{self, ConnectCli, Runner};
use go::cli::Error as CliError;

fn connect_cli(
    c: &Connection,
    discover: impl FnOnce() -> Result<Box<Runner>, &'static str>,
) -> String {
    let attempt = c.reserve(None).unwrap();
    let input: ConnectCli = serde_json::from_value(json!({
        "attemptId":attempt,"billingAcknowledged":true,"archiveAcknowledged":true
    }))
    .unwrap();
    let result = json!(cli::connect(input.begin(c).unwrap(), discover).unwrap());
    let id = result["sessionId"].as_str().unwrap();
    assert_eq!(
        result,
        json!({"connected":true,"sessionId":id,"route":"cli"})
    );
    assert_eq!(result, json!(c.status().unwrap()));
    id.to_owned()
}

fn request(f: &Fixture, id: &str) -> Value {
    let mut input = payload(f, id);
    input["route"] = json!("cli");
    input
}

fn run(f: &Fixture, c: &Connection, input: Value) -> Result<String, &'static str> {
    let approval = reserve(c, input)?;
    let job = approval.begin(c)?;
    approval.run(
        &job,
        &f.workspace,
        &f.files,
        || NOW,
        |_, _| panic!("unexpected direct metadata"),
        |_, _, _| panic!("unexpected direct send"),
    )
}

#[test]
fn cli_requires_both_acknowledgments_and_cannot_take_a_key() {
    let c = Connection::default();
    let mut input = json!({"attemptId":c.reserve(None).unwrap(),"billingAcknowledged":true,"archiveAcknowledged":true});
    for field in ["archiveAcknowledged", "billingAcknowledged"] {
        let mut denied = input.clone();
        denied[field] = json!(false);
        let connect: ConnectCli = serde_json::from_value(denied.clone()).unwrap();
        assert_eq!(connect.begin(&c).err(), Some("approval_required"));
        denied.as_object_mut().unwrap().remove(field);
        assert!(serde_json::from_value::<ConnectCli>(denied).is_err());
    }
    input["key"] = json!("fixture");
    assert!(serde_json::from_value::<ConnectCli>(input).is_err());
}

#[test]
fn routes_cannot_cross_and_cli_cannot_bypass_review() {
    let c = Connection::default();
    let f = Fixture::new();
    assert_eq!(run(&f, &c, request(&f, &connect(&c))), Err("disconnected"));
    c.disconnect(None);
    let id = connect_cli(&c, || Ok(Box::new(|_, _, _| panic!("unapproved request"))));
    assert_eq!(run(&f, &c, payload(&f, &id)), Err("disconnected"));
    for field in ["approved", "privacyApproved"] {
        let mut bad = request(&f, &id);
        bad[field] = json!(false);
        assert_eq!(run(&f, &c, bad), Err("approval_required"));
    }
    for route in [Value::Null, json!("direct"), json!("other")] {
        let mut bad = request(&f, &id);
        bad["route"] = route;
        assert_eq!(run(&f, &c, bad), Err("invalid_selection"));
    }
    fs::write(f.root.join(".glimpseignore"), FILE).unwrap();
    assert_eq!(run(&f, &c, request(&f, &id)), Err("stale"));
}

#[test]
fn cli_revalidates_exact_source_consent_target_and_evidence() {
    for case in [
        "valid",
        "disk",
        "cancel",
        "disconnect",
        "request",
        "revision",
        "span",
    ] {
        let f = Fixture::new();
        let c = Connection::default();
        let path = f.path.clone();
        let connection = c.clone();
        let mut answer = f.sample["answer"].clone();
        match case {
            "request" => answer["requestId"] = json!("9-8-7-6"),
            "revision" => answer["revision"] = json!(99),
            "span" => answer["behavior"]["to"] = json!(999),
            _ => (),
        }
        let source = f.sample["source"].clone();
        let id = connect_cli(&c, || {
            Ok(Box::new(move |selection, flag, _| {
                assert_eq!(selection.source, source);
                assert!(!flag.load(Ordering::Acquire));
                match case {
                    "disk" => fs::write(&path, "changed").unwrap(),
                    "cancel" => connection.cancel(selection.request_id),
                    "disconnect" => connection.disconnect(None),
                    _ => (),
                }
                Ok(answer.to_string())
            }))
        });
        let result = run(&f, &c, request(&f, &id));
        match case {
            "valid" => assert_eq!(result, Ok(f.sample["answer"].to_string())),
            "disk" => assert_eq!(result, Err("stale")),
            "cancel" | "disconnect" => assert_eq!(result, Err("cancelled")),
            _ => assert_eq!(result, Err("invalid_response")),
        }
        c.disconnect(None);
    }
}

#[test]
fn cli_rejections_never_retry_or_fall_back() {
    for (error, expected, connected) in [
        (CliError::Auth, "cli_auth", false),
        (CliError::Unavailable, "cli_unavailable", false),
        (CliError::Limit, "limit", true),
        (CliError::Cancelled, "cancelled", true),
        (CliError::Failed, "unavailable", true),
    ] {
        let c = Connection::default();
        let f = Fixture::new();
        let once = Mutex::new(Some(error));
        let id = connect_cli(&c, || {
            Ok(Box::new(move |_, _, _| {
                Err(once.lock().unwrap().take().unwrap())
            }))
        });
        assert_eq!(run(&f, &c, request(&f, &id)), Err(expected));
        assert_eq!(json!(c.status().unwrap())["connected"], connected);
    }
}

#[test]
#[ignore = "explicit opt-in only, may incur provider charges and archive the synthetic request"]
fn live_cli_double() {
    assert_eq!(std::env::var("GLIMPSE_LIVE_GO_CLI").as_deref(), Ok("1"));
    let source = "function double(n){return n*2}";
    let f = Fixture::with_sample(json!({"source":source,"firstLine":4,
        "answer":{"requestId":"7-2-4-9","revision":1,"from":20,"to":20+source.len()}}));
    let c = Connection::default();
    let id = connect_cli(&c, cli::discover);
    let result = run(&f, &c, request(&f, &id));
    c.disconnect(None);
    assert!(!result.unwrap().is_empty());
}

#[test]
fn cli_discovery_and_late_errors_cannot_replace_a_new_session() {
    let c = Connection::default();
    let attempt = c.reserve(None).unwrap();
    let input: ConnectCli = serde_json::from_value(
        json!({"attemptId":attempt,"billingAcknowledged":true,"archiveAcknowledged":true}),
    )
    .unwrap();
    let job = input.begin(&c).unwrap();
    c.disconnect(Some(&attempt));
    assert_eq!(
        cli::connect(job, || panic!("cancelled discovery")).err(),
        Some("cancelled")
    );
    let f = Fixture::new();
    let connection = c.clone();
    let id = connect_cli(&c, || {
        Ok(Box::new(move |_, _, _| {
            connection.disconnect(None);
            connect(&connection);
            Err(CliError::Auth)
        }))
    });
    assert_eq!(run(&f, &c, request(&f, &id)), Err("cancelled"));
    let status = json!(c.status().unwrap());
    assert_eq!(status["connected"], true);
    assert!(status.get("route").is_none());
    assert_ne!(status["sessionId"], id);
}
