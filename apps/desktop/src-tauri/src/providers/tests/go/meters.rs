use super::*;

#[test]
fn no_usage_or_unsuccessful_http_response_can_never_pass() {
    assert_eq!(check(approved(), None, NOW), Err(Block::UsageUnknown));
    let body = snapshot().to_string();
    for (status, reason) in [
        (401, Block::PermissionRequired),
        (403, Block::CoverageUnverified),
        (429, Block::UsageUnknown),
        (503, Block::UsageUnknown),
    ] {
        assert_eq!(
            Usage::parse(status, body.as_bytes(), NOW).unwrap_err(),
            reason
        );
    }
    assert_eq!(
        Usage::parse(200, body.as_bytes(), 0).unwrap_err(),
        Block::UsageUnknown
    );
}

#[test]
fn rejects_missing_ambiguous_and_excessive_data() {
    let good = snapshot().to_string();
    let duplicate = good.replacen("\"percent\":", "\"percent\":100,\"percent\":", 1);
    let array = format!("[{}]", snapshot()["usage"]);
    let large = " ".repeat(4096) + &good;
    for bytes in [
        b"".as_slice(),
        b"\xff",
        b"{}",
        b"{",
        duplicate.as_bytes(),
        array.as_bytes(),
        large.as_bytes(),
    ] {
        assert_eq!(
            Usage::parse(200, bytes, NOW).unwrap_err(),
            Block::UsageUnknown
        );
    }
    let mut body = snapshot();
    body["usage"]["extra"] = body["usage"]["weekly"].clone();
    assert!(parse(&body).is_err());
}

#[test]
fn each_window_can_block_the_entire_selection() {
    for window in ["rolling", "weekly", "monthly"] {
        let mut missing = snapshot();
        missing["usage"].as_object_mut().unwrap().remove(window);
        assert!(parse(&missing).is_err());
        for (key, value, reason) in [
            ("status", json!("unknown"), Block::UsageUnknown),
            ("percent", json!(101), Block::UsageUnknown),
            ("percent", json!(-1), Block::UsageUnknown),
            ("percent", json!(0.5), Block::UsageUnknown),
            ("percent", json!("30"), Block::UsageUnknown),
            ("resetsAt", json!(null), Block::UsageUnknown),
            (
                "resetsAt",
                json!("2024-02-29T00:00:00.000Z"),
                Block::UsageStale,
            ),
        ] {
            let mut body = snapshot();
            body["usage"][window][key] = value;
            assert_eq!(parse(&body).unwrap_err(), reason);
        }
    }
}

#[test]
fn age_clock_rollback_and_earliest_reset_are_rechecked() {
    let usage = parse(&snapshot()).unwrap();
    assert_eq!(check(approved(), Some(&usage), NOW + 59_999), Ok(()));
    for now in [NOW - 1, NOW + 60_000, u64::MAX] {
        assert_eq!(check(approved(), Some(&usage), now), Err(Block::UsageStale));
    }
    for window in ["rolling", "weekly", "monthly"] {
        let mut body = snapshot();
        body["usage"][window]["resetsAt"] = json!("2024-02-29T00:00:00.001Z");
        let usage = parse(&body).unwrap();
        assert_eq!(check(approved(), Some(&usage), NOW), Ok(()));
        assert_eq!(
            check(approved(), Some(&usage), NOW + 1),
            Err(Block::UsageStale)
        );
    }
}

#[test]
fn reset_requires_valid_utc_calendar_time() {
    for reset in [
        "",
        "2024-02-30T00:00:00Z",
        "2100-02-29T01:02:03Z",
        "2025-00-10T00:00:00Z",
        "2025-12-01T24:00:00Z",
        "2025-12-01T00:60:00Z",
        "2025-12-01T00:00:60Z",
        "2025-12-01T00:00:00",
        "2025-12-01T00:00:00.00XZ",
        "2025-12-01T00:00:00+24:00",
        "2025-12-01T00:00:00+01:60",
        "2025-12-01T00:00:00+01:0",
        "2025-12-01T00:00:00.Z",
        "2025-12-01T00:00:🦀Z",
    ] {
        let mut body = snapshot();
        body["usage"]["rolling"]["resetsAt"] = json!(reset);
        assert_eq!(parse(&body).unwrap_err(), Block::UsageUnknown);
    }
}

fn managed() -> Access {
    Access {
        coverage: Coverage::ProviderManaged,
        balance_fallback: BalanceFallback::ProviderManaged,
        ..approved()
    }
}

#[test]
fn only_acknowledged_provider_management_allows_exhausted_windows() {
    for window in ["rolling", "weekly", "monthly"] {
        for (status, percent) in [("rate-limited", 100), ("rate-limited", 99), ("ok", 100)] {
            let mut body = snapshot();
            body["usage"][window]["status"] = json!(status);
            body["usage"][window]["percent"] = json!(percent);
            let usage = parse(&body).unwrap();
            assert_eq!(
                check(approved(), Some(&usage), NOW),
                Err(Block::LimitReached)
            );
            assert_eq!(
                check(
                    Access {
                        coverage: Coverage::Covered,
                        ..managed()
                    },
                    Some(&usage),
                    NOW
                ),
                Err(Block::LimitReached)
            );
            assert_eq!(check(managed(), Some(&usage), NOW), Ok(()));
            assert_eq!(
                check(managed(), Some(&usage), NOW + 60_000),
                Err(Block::UsageStale)
            );
            body["usage"][window]["percent"] = json!(101);
            assert_eq!(parse(&body).unwrap_err(), Block::UsageUnknown);
        }
    }
}

#[test]
fn managed_coverage_never_substitutes_for_approval_or_evidence() {
    let usage = parse(&snapshot()).unwrap();
    let policy = |access| check(access, Some(&usage), NOW);
    for balance_fallback in [
        BalanceFallback::Unknown,
        BalanceFallback::Possible,
        BalanceFallback::Prevented,
    ] {
        assert_eq!(
            policy(Access {
                balance_fallback,
                ..managed()
            }),
            Err(Block::CoverageUnverified)
        );
    }
    for coverage in [Coverage::Unknown, Coverage::Excluded] {
        assert_eq!(
            policy(Access {
                coverage,
                ..managed()
            }),
            Err(Block::CoverageUnverified)
        );
    }
    assert_eq!(
        policy(Access {
            workspace_consent: false,
            ..managed()
        }),
        Err(Block::ConsentRequired)
    );
    assert_eq!(
        policy(Access {
            privacy: Privacy::Unknown,
            ..managed()
        }),
        Err(Block::PrivacyUnverified)
    );
    assert_eq!(
        policy(Access {
            model_request_allowed: false,
            ..managed()
        }),
        Err(Block::PermissionRequired)
    );
    assert_eq!(check(managed(), None, NOW), Err(Block::UsageUnknown));
}

#[test]
fn reset_offsets_cross_dates_and_sub_milliseconds_never_extend_validity() {
    for (reset, ms) in [
        ("2024-02-29T01:00:00.1+01:00", 100),
        ("2024-02-28T18:30:00.012345-0530", 12),
        ("2024-02-29T00:00:00.001999999Z", 1),
        ("2024-02-29T02:00:00,01+02", 10),
    ] {
        let mut body = snapshot();
        body["usage"]["weekly"]["resetsAt"] = json!(reset);
        let usage = parse(&body).unwrap();
        assert_eq!(check(managed(), Some(&usage), NOW + ms - 1), Ok(()));
        assert_eq!(
            check(managed(), Some(&usage), NOW + ms),
            Err(Block::UsageStale)
        );
    }
}
