use super::json::object;
use serde::Deserialize;
use serde_json::value::RawValue;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Usage<'a> {
    input_tokens: u64,
    output_tokens: u64,
    cost: &'a RawValue,
    opencode: &'a RawValue,
    #[serde(default, borrow)]
    server_tool_use: Option<&'a RawValue>,
    cache_creation_input_tokens: Option<u64>,
    cache_read_input_tokens: Option<u64>,
    #[serde(rename = "cache_creation")]
    _cache_details: Option<CacheCreation>,
    #[serde(rename = "inference_geo")]
    _geo: Option<String>,
    #[serde(rename = "service_tier")]
    _tier: Option<String>,
    #[serde(rename = "speed")]
    _speed: Option<String>,
    output_tokens_details: Option<OutputDetails>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CacheCreation {
    #[serde(rename = "ephemeral_1h_input_tokens")]
    _hour: Option<u64>,
    #[serde(rename = "ephemeral_5m_input_tokens")]
    _five_minutes: Option<u64>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct OutputDetails {
    thinking_tokens: u64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Report {
    billing_source: String,
    allowance: Option<f64>,
    #[serde(default)]
    estimated: bool,
    list_cost: Option<f64>,
    tokens: Option<std::collections::BTreeMap<String, u64>>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ServerTools {
    #[serde(default)]
    web_search_requests: u64,
    #[serde(default)]
    web_fetch_requests: u64,
}

fn exact_zero(cost: &str) -> bool {
    cost == "0"
        || cost
            .strip_prefix("0.")
            .is_some_and(|s| s.bytes().all(|b| b == b'0'))
}

pub(super) fn reported_go_usage(json: &str) -> bool {
    let Some(usage) = object::<Usage>(json) else {
        return false;
    };
    let has_input = usage.input_tokens > 0
        || usage.cache_creation_input_tokens.unwrap_or_default() > 0
        || usage.cache_read_input_tokens.unwrap_or_default() > 0;
    if !has_input || usage.output_tokens == 0 {
        return false;
    }
    if usage
        .output_tokens_details
        .is_some_and(|d| d.thinking_tokens > usage.output_tokens)
    {
        return false;
    }
    if let Some(tools) = usage.server_tool_use {
        let Some(counts) = object::<ServerTools>(tools.get()) else {
            return false;
        };
        if counts.web_search_requests != 0 || counts.web_fetch_requests != 0 {
            return false;
        }
    }
    let Some(report) = object::<Report>(usage.opencode.get()) else {
        return false;
    };
    let valid_charge = match report.billing_source.as_str() {
        "go" | "go-plus" => {
            exact_zero(usage.cost.get())
                && report.allowance.is_some_and(|a| a.is_finite() && a > 0.0)
        }
        "balance" => {
            report.allowance.is_none()
                && serde_json::from_str::<f64>(usage.cost.get()).is_ok_and(|cost| {
                    cost.is_finite() && (cost > 0.0 || exact_zero(usage.cost.get()))
                })
        }
        _ => false,
    };
    valid_charge
        && !report.estimated
        && report.list_cost.is_none_or(|cost| cost >= 0.0)
        && report.tokens.is_none_or(|counts| {
            counts.get("output").is_some_and(|&output| {
                output > 0
                    && counts
                        .get("reasoning")
                        .is_none_or(|&reasoning| reasoning <= output)
            })
        })
}
