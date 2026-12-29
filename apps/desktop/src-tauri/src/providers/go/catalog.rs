use super::{MODEL, json::unique_object};
use serde_json::Value;
use std::collections::BTreeSet;

pub(super) const MAX_BYTES: usize = 256 * 1024;
const MAX_ENTRIES: usize = 128;
const BASE: &str = "https://opencode.ai/inference/go/anthropic/v1";

pub(super) fn available(status: u16, body: &[u8]) -> Option<()> {
    if status != 200 || body.len() > MAX_BYTES {
        return None;
    }
    let text = std::str::from_utf8(body).ok()?;
    unique_object(text).then_some(())?;
    let list: Value = serde_json::from_str(text).ok()?;
    let entries = list["data"].as_array()?;
    if list.as_object()?.len() != 2 || list["object"] != "list" || entries.len() > MAX_ENTRIES {
        return None;
    }
    let mut ids = BTreeSet::new();
    for entry in entries {
        let id = entry["id"].as_str()?;
        let name = entry["name"].as_str()?;
        if id.is_empty()
            || id.contains(|c: char| c.is_whitespace() || c.is_control())
            || !ids.insert(id.to_ascii_lowercase())
            || entry["object"] != "model"
            || entry["created"].as_u64().is_none()
            || entry["owned_by"] != "opencode"
            || name.trim().is_empty()
            || entry["go"]["monthly_usage"].is_null()
            || !entry["go"]["training"].is_boolean()
            || !entry["go"]["limited_regions"].is_boolean()
            || !entry["go"]["zdr"].is_boolean()
        {
            return None;
        }
        if id.eq_ignore_ascii_case(MODEL) || name.trim().eq_ignore_ascii_case("Qwen3.8 Flash") {
            let api = entry["api"].as_object()?;
            if id != MODEL
                || name != "Qwen3.8 Flash"
                || entry["go"]["training"] != false
                || entry["go"]["limited_regions"] != false
                || entry["go"]["zdr"] != true
                || entry["type"] != "chat"
                || api.len() != 1
                || api.get("messages")?["base_url"] != BASE
                || entry["api"]["messages"]["sdk"]["aisdk"] != "@ai-sdk/anthropic"
            {
                return None;
            }
        }
    }
    ids.contains(MODEL).then_some(())
}
