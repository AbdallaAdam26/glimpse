use super::*;

#[test]
fn invalidated_reviews_never_dispatch() {
    let f = Fixture::new();
    let mut wrong_file = f.review();
    wrong_file.relative = "other.ts";
    assert_eq!(
        wrong_file.prepare(&f.expected, f.selection(), NOW).err(),
        Some(Error::Workspace)
    );
    let mut misplaced = f.selection();
    misplaced.first_line += 1;
    assert_eq!(
        f.review().prepare(&f.expected, misplaced, NOW).err(),
        Some(Error::Gate(go_gate::Error::StaleSelection))
    );
    let mut unrelated = f.selection();
    let changed = unrelated.source.replace("trim", "join");
    unrelated.source = &changed;
    assert_eq!(
        f.review().prepare(&f.expected, unrelated, NOW).err(),
        Some(Error::Gate(go_gate::Error::StaleSelection))
    );
    let no_send = |_: &go::SessionId,
                   _: &str,
                   _: &std::sync::atomic::AtomicBool|
     -> Result<(u16, Vec<u8>), ()> { panic!("unexpected dispatch") };
    let request = f.request();
    request.cancellation().cancel();
    assert_eq!(
        request.execute(|| Some(f.selection()), || NOW, no_send),
        Err(Error::Cancelled)
    );
    let request = f.request();
    assert_eq!(
        request.execute(|| None, || NOW, no_send),
        Err(Error::Gate(go_gate::Error::StaleSelection))
    );
    let request = f.request();
    let mut changed = f.selection();
    changed.revision += 1;
    assert_eq!(
        request.execute(|| Some(Selection { ..changed }), || NOW, no_send),
        Err(Error::Gate(go_gate::Error::StaleSelection))
    );
    let request = f.request();
    f.state.lock().unwrap().consent.revoke();
    assert_eq!(
        request.execute(|| Some(f.selection()), || NOW, no_send),
        Err(Error::Gate(go_gate::Error::Blocked(
            go::Block::ConsentRequired
        )))
    );
}

#[test]
fn cancellation_and_late_selection_changes_discard_valid_replies() {
    let f = Fixture::new();
    let request = f.request();
    let stop = request.cancellation();
    let result = request.execute(
        || Some(f.selection()),
        || NOW,
        |_, _, cancelled| {
            stop.cancel();
            assert!(cancelled.load(Ordering::Acquire));
            Ok::<_, ()>((200, f.response().to_string().into_bytes()))
        },
    );
    assert_eq!(result, Err(Error::Cancelled));
    let changed = std::cell::Cell::new(false);
    let result = f.request().execute(
        || {
            let mut selection = f.selection();
            if changed.get() {
                selection.revision += 1;
            }
            Some(selection)
        },
        || NOW,
        |_, _, _| {
            changed.set(true);
            Ok::<_, ()>((200, f.response().to_string().into_bytes()))
        },
    );
    assert_eq!(result, Err(Error::Gate(go_gate::Error::StaleSelection)));
}

#[test]
fn workspace_reselection_reopen_replacement_and_exclusion_discard_replies() {
    for change in ["reselect", "reopen", "replace", "exclude"] {
        let f = Fixture::new();
        let result = f.run(|| {
            match change {
                "reselect" => {
                    f.workspace.choose(|| Some(f.root.clone())).unwrap();
                }
                "reopen" => {
                    f.workspace
                        .read()
                        .unwrap()
                        .open(&f.id, FILE, &mut f.files.lock().unwrap())
                        .unwrap();
                }
                "replace" => {
                    let old = f.root.join("old.ts");
                    fs::rename(&f.path, &old).unwrap();
                    fs::copy(old, &f.path).unwrap();
                }
                _ => fs::write(f.root.join(".glimpseignore"), FILE).unwrap(),
            }
            f.response()
        });
        assert_eq!(result, Err(Error::Workspace), "{change}");
    }
}

#[test]
fn fresh_grants_and_new_authorizations_do_not_revive_requests() {
    let f = Fixture::new();
    let result = f.run(|| {
        let mut state = f.state.lock().unwrap();
        state.consent.revoke();
        let scope = go_gate::scope(&f.id).unwrap();
        state.consent.set_scope(Some(scope.clone()));
        let review = state.consent.review().unwrap();
        assert!(state.consent.grant(review, &scope));
        f.response()
    });
    assert_eq!(
        result,
        Err(Error::Gate(go_gate::Error::Blocked(
            go::Block::ConsentRequired
        )))
    );
    let result = f.run(|| {
        let _new = f.state.lock().unwrap().session.begin();
        f.response()
    });
    assert_eq!(
        result,
        Err(Error::Gate(go_gate::Error::Blocked(
            go::Block::CoverageUnverified
        )))
    );
}

#[test]
fn unverified_privacy_or_possible_balance_fallback_block_dispatch() {
    for (privacy, fallback, reason) in [
        (
            go::Privacy::Unknown,
            go::BalanceFallback::Prevented,
            go::Block::PrivacyUnverified,
        ),
        (
            go::Privacy::Approved,
            go::BalanceFallback::Possible,
            go::Block::BalanceRisk,
        ),
    ] {
        let f = Fixture::new();
        let request = f.request();
        f.state.lock().unwrap().access = f.expected.bind_access(go::Access {
            privacy,
            balance_fallback: fallback,
            coverage: go::Coverage::Covered,
            model_request_allowed: true,
            ..go::Access::default()
        });
        let result = request.execute::<()>(
            || Some(f.selection()),
            || NOW,
            |_, _, _| panic!("unexpected dispatch"),
        );
        assert_eq!(result, Err(Error::Gate(go_gate::Error::Blocked(reason))));
    }
}

#[test]
fn failures_do_not_expose_the_response_or_transport_diagnostics() {
    let f = Fixture::new();
    let result = f.request().execute(
        || Some(f.selection()),
        || NOW,
        |_, body, _| Err(body.to_owned()),
    );
    assert_eq!(result, Err(Error::Transport));
    let result = f.run(|| {
        let mut reply = f.response();
        reply["usage"]["cost"] = json!(1);
        reply
    });
    assert_eq!(
        result,
        Err(Error::Gate(go_gate::Error::Message(
            go::MessageError::BillingUnverified
        )))
    );
    let result = f.run(|| {
        let mut answer = f.sample["answer"].clone();
        answer["behavior"]["from"] = json!(91);
        answer["behavior"]["to"] = json!(92);
        let mut reply = f.response();
        reply["content"][0]["text"] = json!(answer.to_string());
        reply
    });
    assert_eq!(result, Err(Error::Gate(go_gate::Error::WrongCandidate)));
}

#[test]
fn stale_usage_at_reply_disallows_release() {
    let f = Fixture::new();
    let now = std::cell::Cell::new(NOW);
    let result = f.request().execute(
        || Some(f.selection()),
        || now.get(),
        |_, _, _| {
            now.set(NOW + 60_000);
            Ok::<_, ()>((200, f.response().to_string().into_bytes()))
        },
    );
    assert_eq!(
        result,
        Err(Error::Gate(go_gate::Error::Blocked(go::Block::UsageStale)))
    );
}

#[test]
fn unsuccessful_http_or_disabled_policy_never_releases_a_valid_answer() {
    let f = Fixture::new();
    for (status, failure) in [
        (429, go_gate::Error::Blocked(go::Block::LimitReached)),
        (503, go_gate::Error::Message(go::MessageError::HttpStatus)),
    ] {
        let result = f.request().execute(
            || Some(f.selection()),
            || NOW,
            |_, _, _| Ok::<_, ()>((status, f.response().to_string().into_bytes())),
        );
        assert_eq!(result, Err(Error::Gate(failure)));
    }
    let result = f.run(|| {
        f.state.lock().unwrap().policy = go::Policy::Disabled;
        f.response()
    });
    assert_eq!(
        result,
        Err(Error::Gate(go_gate::Error::Blocked(go::Block::Disabled)))
    );
}
