use super::*;

#[test]
fn cancellation_disconnect_quota_and_mismatched_replies_fail_closed() {
    let c = Connection::default();
    let f = Fixture::new();
    let input = payload(&f, &connect(&c));
    for (status, error) in [(429, "limit"), (200, "invalid_response")] {
        assert_eq!(
            execute(&f, &c, input.clone(), |_| (
                status,
                json!({"unexpected":"fixture"})
            )),
            Err(error)
        );
    }
    assert_eq!(
        execute(&f, &c, input.clone(), |_| {
            c.cancel(f.selection().request_id);
            (200, f.response())
        }),
        Err("cancelled")
    );
    assert_eq!(
        execute(&f, &c, input, |_| {
            c.disconnect(None);
            (200, f.response())
        }),
        Err("cancelled")
    );
    assert_eq!(json!(c.status().unwrap())["connected"], false);
}

#[test]
fn early_cancel_never_dispatches_or_disables_other_requests() {
    let f = Fixture::new();
    let c = Connection::default();
    let input = payload(&f, &connect(&c));
    let delayed = reserve(&c, input.clone()).unwrap();
    c.cancel(f.selection().request_id);
    for i in 0..256 {
        c.cancel(&format!("9-8-7-{i}"));
    }
    assert_eq!(delayed.begin(&c).err(), Some("cancelled"));
    let mut next = input;
    next["selection"]["requestId"] = json!("2-1-8-5");
    assert_eq!(execute(&f, &c, next, |_| (429, Value::Null)), Err("limit"));
}

#[test]
fn refresh_cannot_reuse_old_evidence_or_revive_stale_reviews() {
    for (case, reason) in [
        ("unauthorized", "invalid_key"),
        ("revoked", "disconnected"),
        ("expired", "unavailable"),
        ("quota", "limit"),
        ("cancel", "cancelled"),
        ("reopen", "stale"),
    ] {
        let c = Connection::default();
        let f = Fixture::new();
        let input = reserve(&c, payload(&f, &connect(&c))).unwrap();
        let job = input.begin(&c).unwrap();
        let result = input.run(
            &job,
            &f.workspace,
            &f.files,
            || if case == "expired" { NOW + 60_000 } else { NOW },
            |account, flag| {
                assert!(f.files.try_lock().is_ok());
                assert!(f.workspace.current.try_write().is_ok());
                assert!(account.state.try_lock().unwrap().usage.is_none());
                assert_eq!(
                    policy_with_consent(account),
                    Err(go::Block::PermissionRequired)
                );
                match case {
                    "unauthorized" => return Err("invalid_key"),
                    "revoked" => return Err("disconnected"),
                    "quota" => return Err("limit"),
                    "cancel" => c.cancel(f.selection().request_id),
                    "reopen" => {
                        f.workspace
                            .read()
                            .unwrap()
                            .open(&f.id, FILE, &mut f.files.lock().unwrap())
                            .unwrap();
                    }
                    _ => (),
                }
                evidence(account, flag)
            },
            |_, _, _| panic!("invalid refresh reached transport"),
        );
        assert_eq!(result, Err(reason));
        let account = job.account.clone().unwrap();
        drop(job);
        if matches!(case, "unauthorized" | "revoked") {
            assert_eq!(json!(c.status().unwrap())["connected"], false);
            connect(&c);
        }
        if matches!(case, "quota" | "cancel") {
            assert_eq!(
                policy_with_consent(&account),
                Err(go::Block::PermissionRequired)
            );
        }
        assert!(account.state.lock().unwrap().consent.review().is_none());
    }
}

#[test]
fn exhausted_meter_defers_to_one_provider_decision_and_429_stops() {
    let f = Fixture::new();
    let c = Connection::default();
    let input = reserve(&c, payload(&f, &connect(&c))).unwrap();
    let job = input.begin(&c).unwrap();
    let mut sent = false;
    let result = input.run(
        &job,
        &f.workspace,
        &f.files,
        || NOW,
        |account, _| {
            let (catalog, _) = bound_evidence(&account.expected);
            let meter =
                json!({"status":"rate-limited","percent":100,"resetsAt":"2030-01-02T00:00:00Z"});
            let usage = json!({"usage":{"rolling":meter,"weekly":meter,"monthly":meter}});
            let usage = account
                .expected
                .parse_usage(200, usage.to_string().as_bytes(), NOW)
                .unwrap();
            Ok((catalog, usage))
        },
        |dispatch, flag, _| {
            dispatch.send_with(flag, |_, body, _| {
                assert_eq!(body, go::prepare_body(&f.selection()).unwrap());
                sent = true;
                Ok::<_, ()>((429, Vec::new()))
            })
        },
    );
    assert!(sent);
    assert_eq!(result, Err("limit"));
}

#[test]
fn authorization_failure_revokes_only_the_original_session() {
    let c = Connection::default();
    let f = Fixture::new();
    for code in [401, 403] {
        let input = payload(&f, &connect(&c));
        assert_eq!(
            execute(&f, &c, input.clone(), |_| (code, Value::Null)),
            Err("invalid_key")
        );
        assert_eq!(
            json!(c.status().unwrap()),
            json!({"connected":false,"sessionId":null})
        );
        assert_eq!(execute(&f, &c, input, |_| panic!()), Err("disconnected"));
    }
    let input = payload(&f, &connect(&c));
    let mut replacement = String::new();
    assert_eq!(
        execute(&f, &c, input, |_| {
            c.disconnect(None);
            replacement = connect(&c);
            (403, Value::Null)
        }),
        Err("cancelled")
    );
    assert_eq!(json!(c.status().unwrap())["sessionId"], replacement);
}

#[test]
fn privacy_permission_is_explicit_on_every_selection() {
    let c = Connection::default();
    let f = Fixture::new();
    let mut input = payload(&f, &connect(&c));
    assert!(execute(&f, &c, input.clone(), |_| (200, f.response())).is_ok());
    input["privacyApproved"] = json!(false);
    assert_eq!(
        execute(&f, &c, input.clone(), |_| panic!()),
        Err("approval_required")
    );
    input.as_object_mut().unwrap().remove("privacyApproved");
    assert_eq!(
        execute(&f, &c, input, |_| panic!()),
        Err("invalid_selection")
    );
}

#[test]
fn disconnect_or_supersession_before_begin_prevents_late_connect() {
    let c = Connection::default();
    for targeted in [false, true] {
        let id = c.reserve(None).unwrap();
        c.disconnect(targeted.then_some(&id));
        assert_eq!(connect_input(&id, true).begin(&c).err(), Some("cancelled"));
    }
    let old = c.reserve(None).unwrap();
    let latest = c.reserve(None).unwrap();
    assert_eq!(connect_input(&old, true).begin(&c).err(), Some("cancelled"));
    let (job, key) = connect_input(&latest, true).begin(&c).unwrap();
    c.disconnect(Some(&old));
    assert!(job.connect(key, evidence).is_ok());
    c.disconnect(Some(&old));
    assert_eq!(json!(c.status().unwrap())["connected"], true);
    c.disconnect(Some(&latest));
    assert_eq!(json!(c.status().unwrap())["connected"], false);
    assert_eq!(
        connect_input(&latest, true).begin(&c).err(),
        Some("cancelled")
    );
}

#[test]
fn delayed_metadata_cannot_replace_a_new_connection() {
    let c = Connection::default();
    let id = c.reserve(None).unwrap();
    let (job, key) = connect_input(&id, true).begin(&c).unwrap();
    let mut replacement = String::new();
    let result = job.connect(key, |account, flag| {
        c.disconnect(Some(&id));
        replacement = connect(&c);
        evidence(account, flag)
    });
    assert_eq!(result.err(), Some("cancelled"));
    c.disconnect(Some(&id));
    assert_eq!(json!(c.status().unwrap())["sessionId"], replacement);
}

#[test]
fn reservation_is_one_use_and_bound_to_the_exact_request() {
    let c = Connection::default();
    let f = Fixture::new();
    let mut input = payload(&f, &connect(&c));
    let session = input["sessionId"].as_str().unwrap();
    let attempt = c
        .reserve(Some((session, f.selection().request_id)))
        .unwrap();
    input["attemptId"] = json!(attempt);
    let approval: Approval = serde_json::from_value(input.clone()).unwrap();
    input["selection"]["requestId"] = json!("1-2-3-4");
    let swapped: Approval = serde_json::from_value(input).unwrap();
    assert_eq!(swapped.begin(&c).err(), Some("cancelled"));
    let job = approval.begin(&c).unwrap();
    assert_eq!(approval.begin(&c).err(), Some("cancelled"));
    drop(job);
    assert_eq!(approval.begin(&c).err(), Some("cancelled"));
}

#[test]
fn cancellation_releases_consent_before_transport_unwinds() {
    let c = Connection::default();
    let f = Fixture::new();
    let id = connect(&c);
    let approval = reserve(&c, payload(&f, &id)).unwrap();
    let job = approval.begin(&c).unwrap();
    let account = job.account.clone().unwrap();
    let mut replacement = None;
    let result = approval.run(
        &job,
        &f.workspace,
        &f.files,
        || NOW,
        evidence,
        |dispatch, flag, _| {
            dispatch.send_with(flag, |_, _, _| {
                assert_eq!(policy_with_consent(&account), Ok(()));
                c.cancel(f.selection().request_id);
                assert!(account.state.lock().unwrap().consent.review().is_none());
                assert_eq!(
                    policy_with_consent(&account),
                    Err(go::Block::PrivacyUnverified)
                );
                let mut next = payload(&f, &id);
                next["selection"]["requestId"] = json!("1-2-3-4");
                replacement = Some(reserve(&c, next).unwrap());
                Ok::<_, ()>((403, Vec::new()))
            })
        },
    );
    assert_eq!(result, Err("cancelled"));
    drop(job);
    let next = replacement.unwrap();
    assert!(next.begin(&c).is_ok());
}
