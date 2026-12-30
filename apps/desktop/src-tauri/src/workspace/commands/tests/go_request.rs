mod bridge;
mod disk;
mod invalidation;

use super::*;
use crate::go_request::{Error, Request, Review, State};
use glimpse::{
    consent::Consent,
    go_gate,
    providers::{Selection, go},
};
use serde_json::{Value, json};
use std::{path::PathBuf, sync::atomic::Ordering};

const NOW: u64 = 1_893_456_000_000;
const FILE: &str = "label.ts";

fn bound_evidence(expected: &go::SessionId) -> (go::BoundCatalog, go::BoundUsage) {
    let meter = json!({"status":"ok","percent":20,"resetsAt":"2030-01-02T00:00:00Z"});
    let usage = json!({"usage":{"rolling":meter,"weekly":meter,"monthly":meter}});
    let usage = expected
        .parse_usage(200, usage.to_string().as_bytes(), NOW)
        .unwrap();
    let catalog = expected
        .parse_catalog(
            200,
            include_bytes!("../../../../tests/fixtures/go_catalog.json"),
            NOW,
        )
        .unwrap();
    (catalog, usage)
}

struct Fixture {
    _temp: tempfile::TempDir,
    root: PathBuf,
    path: String,
    workspace: WorkspaceState,
    files: Mutex<Session>,
    id: String,
    expected: go::SessionId,
    state: Mutex<State>,
    sample: Value,
}

impl Fixture {
    fn new() -> Self {
        let sample: Value =
            serde_json::from_str(include_str!("../../../../tests/fixtures/selection.json"))
                .unwrap();
        Self::with_sample(sample)
    }

    fn with_sample(sample: Value) -> Self {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().canonicalize().unwrap().join("project");
        fs::create_dir(&root).unwrap();
        let path = root.join(FILE);
        let source = sample["source"].as_str().unwrap();
        fs::write(
            &path,
            format!("// before fixture\n\n\n{source}\n// after").replace('\n', "\r\n"),
        )
        .unwrap();
        let workspace = WorkspaceState::default();
        let id = workspace.choose(|| Some(root.clone())).unwrap().unwrap().id;
        let mut files = Session::default();
        workspace
            .read()
            .unwrap()
            .open(&id, FILE, &mut files)
            .unwrap();

        let mut consent = Consent::default();
        let scope = go_gate::scope(&id).unwrap();
        consent.set_scope(Some(scope.clone()));
        assert!(consent.grant(consent.review().unwrap(), &scope));
        let mut session = go::Session::default();
        let expected = session.begin();
        let access = expected.bind_access(go::Access {
            model_request_allowed: true,
            coverage: go::Coverage::Covered,
            privacy: go::Privacy::Approved,
            balance_fallback: go::BalanceFallback::Prevented,
            ..go::Access::default()
        });
        let (catalog, usage) = bound_evidence(&expected);
        let state = State {
            consent,
            session,
            policy: go::Policy::SelectionOnly,
            access,
            usage: Some(usage),
            catalog: Some(catalog),
        };
        Self {
            _temp: temp,
            root,
            path: path.into_os_string().into_string().unwrap(),
            workspace,
            files: Mutex::new(files),
            id,
            expected,
            state: Mutex::new(state),
            sample,
        }
    }

    fn selection(&self) -> Selection<'_> {
        let answer = &self.sample["answer"];
        Selection {
            request_id: answer["requestId"].as_str().unwrap(),
            revision: answer["revision"].as_u64().unwrap(),
            from: answer["from"].as_u64().unwrap(),
            to: answer["to"].as_u64().unwrap(),
            first_line: self.sample["firstLine"].as_u64().unwrap(),
            complete: true,
            source: self.sample["source"].as_str().unwrap(),
        }
    }

    fn review(&self) -> Review<'_> {
        Review {
            workspace: &self.workspace,
            files: &self.files,
            state: &self.state,
            id: &self.id,
            path: &self.path,
            relative: FILE,
        }
    }

    fn request(&self) -> Request<'_> {
        self.review()
            .prepare(&self.expected, self.selection(), NOW)
            .unwrap()
    }

    fn response(&self) -> Value {
        json!({
            "id":"msg_fixture","type":"message","role":"assistant","model":"qwen3.8-flash",
            "stop_reason":"end_turn","stop_sequence":null,
            "content":[{"type":"text","text":self.sample["answer"].to_string()}],
            "usage":{"input_tokens":10,"output_tokens":20,"cost":0,
                "opencode":{"billing_source":"go","allowance":1}}
        })
    }

    fn run(&self, send: impl FnOnce() -> Value) -> Result<String, Error> {
        self.request().execute(
            || Some(self.selection()),
            || NOW,
            |_, _, _| Ok::<_, ()>((200, send().to_string().into_bytes())),
        )
    }
}

#[test]
fn only_reviewed_source_crosses_the_unlocked_transport_boundary() {
    let f = Fixture::new();
    let result = f.request().execute(
        || Some(f.selection()),
        || NOW,
        |expected, body, cancelled| {
            assert!(!cancelled.load(Ordering::Acquire));
            assert!(f.workspace.current.try_write().is_ok());
            assert!(f.files.try_lock().is_ok());
            let state = f.state.try_lock().unwrap();
            assert!(
                state
                    .session
                    .catalog_current(expected, state.catalog.as_ref().unwrap(), NOW)
            );
            let request: Value = serde_json::from_str(body).unwrap();
            assert_eq!(
                request["messages"],
                json!([{"role":"user","content":f.sample["source"]}])
            );
            for excluded in [&f.path, FILE, "before fixture", "// after"] {
                assert!(!body.contains(excluded));
            }
            Ok::<_, ()>((200, f.response().to_string().into_bytes()))
        },
    );
    assert_eq!(result, Ok(f.sample["answer"].to_string()));
}
