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
            ("status", json!("rate-limited"), Block::LimitReached),
            ("status", json!("unknown"), Block::UsageUnknown),
            ("percent", json!(100), Block::LimitReached),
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
        "2025-12-01T00:00:00+01:00",
        "2025-12-01T00:00:🦀Z",
    ] {
        let mut body = snapshot();
        body["usage"]["rolling"]["resetsAt"] = json!(reset);
        assert_eq!(parse(&body).unwrap_err(), Block::UsageUnknown);
    }
}
