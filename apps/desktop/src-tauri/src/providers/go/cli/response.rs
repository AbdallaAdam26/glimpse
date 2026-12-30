use super::Error;
use crate::providers::{Selection, json::unique_object, valid_evidence};
use serde_json::Value;

pub(super) fn candidate(
    bytes: &[u8],
    success: bool,
    selection: &Selection<'_>,
) -> Result<String, Error> {
    let mut lines = std::str::from_utf8(bytes)
        .map_err(|_| Error::Failed)?
        .lines();
    let mut next = || {
        let line = lines.next().ok_or(Error::Failed)?;
        if !unique_object(line) {
            return Err(Error::Failed);
        }
        let event: Value = serde_json::from_str(line).map_err(|_| Error::Failed)?;
        if event["type"] == "error" {
            return Err(match event["error"]["status"].as_u64() {
                Some(401 | 403) => Error::Auth,
                Some(429) => Error::Limit,
                _ => Error::Failed,
            });
        }
        Ok(event)
    };
    let start = next()?;
    let text = next()?;
    let finish = next()?;
    if !success || lines.next().is_some() {
        return Err(Error::Failed);
    }
    let mut ids = std::collections::BTreeSet::new();
    for (event, kind, size) in [
        (&start, "step_start", 4),
        (&text, "text", 6),
        (&finish, "step_finish", 7),
    ] {
        let part = &event["part"];
        if event.as_object().map(|m| m.len()) != Some(4)
            || event["type"] != kind
            || event["timestamp"].as_u64().is_none()
            || event["sessionID"] != start["sessionID"]
            || part.as_object().map(|m| m.len()) != Some(size)
            || part["sessionID"] != start["sessionID"]
            || part["messageID"] != start["part"]["messageID"]
            || !(part["type"] == kind.replace('_', "-") || part["type"] == kind)
            || !["sessionID", "messageID", "id"].iter().all(|key| {
                part[key].as_str().is_some_and(|s| {
                    !s.is_empty() && s.len() <= 256 && s.bytes().all(|b| b.is_ascii_graphic())
                })
            })
            || !ids.insert(part["id"].as_str())
        {
            return Err(Error::Failed);
        }
    }
    let end = &finish["part"];
    if end["reason"] != "stop"
        || !end["cost"].as_f64().is_some_and(|n| n >= 0.0)
        || !end["tokens"].is_object()
        || !text["part"]["time"].is_object()
    {
        return Err(Error::Failed);
    }
    let raw = text["part"]["text"].as_str().ok_or(Error::Failed)?;
    if !valid_evidence(raw, selection.source, selection.from) {
        return Err(Error::Failed);
    }
    let answer: Value = serde_json::from_str(raw).map_err(|_| Error::Failed)?;
    if answer["requestId"] != selection.request_id
        || answer["revision"] != selection.revision
        || answer["to"] != selection.to
    {
        return Err(Error::Failed);
    }
    Ok(raw.to_owned())
}
