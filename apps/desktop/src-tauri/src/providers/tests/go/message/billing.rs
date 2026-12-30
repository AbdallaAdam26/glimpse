use super::*;

#[test]
fn only_reported_go_sources_pass_without_changing_preflight() {
    for source in ["go", "go-plus"] {
        let mut input = envelope();
        input["usage"]["opencode"]["billing_source"] = json!(source);
        input["usage"]["cost"] = json!(0.0);
        input["usage"]["server_tool_use"] = json!({"web_search_requests":0,"web_fetch_requests":0});
        assert_eq!(decode(&input).unwrap(), TEXT);
    }
    let usage = parse(&snapshot()).unwrap();
    let access = Access {
        balance_fallback: BalanceFallback::Unknown,
        ..approved()
    };
    assert_eq!(check(access, Some(&usage), NOW), Err(Block::BalanceRisk));
}

#[test]
fn zero_cost_alone_is_insufficient() {
    for source in ["balance", "byok", "free", "go-teams", "Go", "go ", ""] {
        let mut input = envelope();
        input["usage"]["opencode"]["billing_source"] = json!(source);
        assert_eq!(decode(&input), Err(MessageError::BillingUnverified));
    }
    for field in ["billing_source", "allowance"] {
        let mut input = envelope();
        input["usage"]["opencode"]
            .as_object_mut()
            .unwrap()
            .remove(field);
        assert_eq!(decode(&input), Err(MessageError::BillingUnverified));
    }
    for field in ["cost", "opencode", "output_tokens", "input_tokens"] {
        let mut input = envelope();
        input["usage"].as_object_mut().unwrap().remove(field);
        assert_eq!(decode(&input), Err(MessageError::BillingUnverified));
    }
}

#[test]
fn rejects_ambiguous_amounts_and_conflicting_usage() {
    for value in [
        json!(0.01),
        json!(-1),
        json!("0"),
        json!(null),
        json!(false),
    ] {
        let mut input = envelope();
        input["usage"]["cost"] = value;
        assert_eq!(decode(&input), Err(MessageError::BillingUnverified));
    }
    for value in [json!(0), json!(-1), json!("1"), json!(null)] {
        let mut input = envelope();
        input["usage"]["opencode"]["allowance"] = value;
        assert_eq!(decode(&input), Err(MessageError::BillingUnverified));
    }
    let wire = envelope().to_string();
    for value in ["1e-500", "0,\"cost\":0", "0.5,\"cost\":0"] {
        let changed = wire.replace("\"cost\":0", &format!("\"cost\":{value}"));
        assert!(parse_message(200, changed.as_bytes()).is_err());
    }
    let mut input = envelope();
    input["usage"]["opencode"]["estimated"] = json!(true);
    assert_eq!(decode(&input), Err(MessageError::BillingUnverified));
}

#[test]
fn server_tool_usage_blocks_even_an_end_turn_text_message() {
    for tool in ["web_fetch_requests", "web_search_requests", "other"] {
        let mut input = envelope();
        input["usage"]["server_tool_use"] = json!({(tool):1});
        assert_eq!(decode(&input), Err(MessageError::BillingUnverified));
    }
}

#[test]
fn optional_breakdown_must_be_consistent_with_text_output() {
    let mut input = envelope();
    input["usage"]["opencode"]["tokens"] = json!({
        "input":100,"output":60,"reasoning":5,"cache_read":0,"cache_write_5m":0,"cache_write_1h":0
    });
    assert_eq!(decode(&input).unwrap(), TEXT);
    input["usage"]["opencode"]["tokens"]["reasoning"] = json!(61);
    assert_eq!(decode(&input), Err(MessageError::BillingUnverified));
    input["usage"]["opencode"]["tokens"] = json!({"output":0});
    assert_eq!(decode(&input), Err(MessageError::BillingUnverified));
    input["usage"]["opencode"]["tokens"] = json!({"output":60});
    input["usage"]["opencode"]["list_cost"] = json!(-0.1);
    assert_eq!(decode(&input), Err(MessageError::BillingUnverified));
}

#[test]
fn nested_duplicate_billing_keys_cannot_override_an_earlier_value() {
    let mut input = envelope();
    input["usage"]["opencode"]["tokens"] = json!({"output":60});
    let wire = input
        .to_string()
        .replace("\"output\":60", "\"output\":0,\"output\":60");
    assert_eq!(
        parse_message(200, wire.as_bytes()),
        Err(MessageError::InvalidEnvelope)
    );
}

#[test]
fn provider_managed_balance_reports_do_not_need_go_allowance() {
    let mut input = envelope();
    input["usage"]["opencode"] = json!({
        "billing_source":"balance","list_cost":0.00412,
        "tokens":{"input":100,"output":60,"reasoning":5,"cache_read":0,"cache_write_5m":0,"cache_write_1h":0}
    });
    for cost in [json!(0.00412), json!(0)] {
        input["usage"]["cost"] = cost;
        assert_eq!(decode(&input).unwrap(), TEXT);
    }
    for cost in [json!(-0.1), json!("0.1"), json!(null), json!(false)] {
        input["usage"]["cost"] = cost;
        assert_eq!(decode(&input), Err(MessageError::BillingUnverified));
    }
    input["usage"]["cost"] = json!(0.00412);
    input["usage"]["opencode"]["estimated"] = json!(true);
    assert_eq!(decode(&input), Err(MessageError::BillingUnverified));
}

#[test]
fn native_metadata_is_inert_and_cannot_mask_actions_or_conflicting_counts() {
    let mut input = envelope();
    input["diagnostics"] = Value::Null;
    input["container"] = Value::Null;
    input["usage"]["cache_creation"] =
        json!({"ephemeral_1h_input_tokens":0,"ephemeral_5m_input_tokens":1});
    input["usage"]["service_tier"] = json!("standard");
    input["usage"]["inference_geo"] = json!("global");
    input["usage"]["speed"] = json!("standard");
    input["usage"]["output_tokens_details"] = json!({"thinking_tokens":0});
    assert_eq!(decode(&input).unwrap(), TEXT);
    for (key, value) in [
        ("server_tool_use", json!({"web_search_requests":1})),
        ("output_tokens_details", json!({"thinking_tokens":61})),
        ("cache_creation", json!({"ephemeral_5m_input_tokens":-1})),
        ("service_tier", json!({"tool_use":true})),
    ] {
        let mut invalid = input.clone();
        invalid["usage"][key] = value;
        assert_eq!(decode(&invalid), Err(MessageError::BillingUnverified));
    }
    input["container"] = json!({"id":"fixture"});
    assert_eq!(decode(&input), Err(MessageError::InvalidEnvelope));
    input["container"] = Value::Null;
    input["diagnostics"] = json!({"action":"fixture"});
    assert_eq!(decode(&input), Err(MessageError::InvalidEnvelope));
}

#[test]
fn cached_requests_can_report_zero_uncached_input() {
    let mut input = envelope();
    input["usage"]["input_tokens"] = json!(0);
    assert_eq!(decode(&input), Err(MessageError::BillingUnverified));
    for field in ["cache_read_input_tokens", "cache_creation_input_tokens"] {
        input["usage"][field] = json!(1);
        assert_eq!(decode(&input).unwrap(), TEXT);
        input["usage"][field] = json!(0);
        assert_eq!(decode(&input), Err(MessageError::BillingUnverified));
    }
}
