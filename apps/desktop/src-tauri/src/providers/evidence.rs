use super::{
    json::unique_object,
    selection::{MAX_SAFE_INTEGER, MAX_SOURCE_BYTES, MAX_SOURCE_UNITS},
};
use regex::Regex;
use serde_json::Value;
use std::{collections::BTreeSet, sync::LazyLock};

static PROSE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"[[\p{L}\p{N}]--\p{Default_Ignorable_Code_Point}]").unwrap());
static MEANINGFUL_CODE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"[^\s{}()\[\],;\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]").unwrap()
});
static FORBIDDEN: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"[\p{Cc}\p{Bidi_Control}\u2028\u2029]").unwrap());
static SPACE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\s\uFEFF]+").unwrap());

pub(crate) fn valid_evidence(candidate: &str, source: &str, from: u64) -> bool {
    if candidate.encode_utf16().take(8193).count() > 8192 || !unique_object(candidate) {
        return false;
    }
    let Ok(answer) = serde_json::from_str::<Value>(candidate) else {
        return false;
    };
    check(&answer, source, from).is_some()
}

fn check(answer: &Value, source: &str, from: u64) -> Option<()> {
    let strengths = answer["strengths"].as_array()?;
    let tradeoffs = answer["tradeoffs"].as_array()?;
    let to = answer["to"].as_u64()?;
    if answer.as_object()?.len() != 7
        || answer["requestId"].as_str()?.trim_matches(space).is_empty()
        || answer["revision"].as_u64()? > MAX_SAFE_INTEGER
        || answer["from"].as_u64()? != from
        || to <= from
        || to > MAX_SAFE_INTEGER
        || strengths.len() > 3
        || tradeoffs.len() > 3
        || to - from > MAX_SOURCE_UNITS
        || source.len() > MAX_SOURCE_BYTES
    {
        return None;
    }
    let units: Vec<_> = source.encode_utf16().collect();
    if units.len() as u64 != to - from {
        return None;
    }
    let mut seen = BTreeSet::new();
    for claim in std::iter::once(&answer["behavior"])
        .chain(strengths)
        .chain(tradeoffs)
    {
        let key = check_claim(claim, &units, from)?;
        if !seen.insert(key) {
            return None;
        }
    }
    Some(())
}

fn check_claim(claim: &Value, units: &[u16], from: u64) -> Option<String> {
    let text = claim["text"].as_str()?;
    if claim.as_object()?.len() != 3
        || text.encode_utf16().count() > 240
        || !PROSE.is_match(text)
        || FORBIDDEN.is_match(text)
    {
        return None;
    }
    let offset = |n: &Value| usize::try_from(n.as_u64()?.checked_sub(from)?).ok();
    let span = units.get(offset(&claim["from"])?..offset(&claim["to"])?)?;
    let excerpt = String::from_utf16(span).ok()?;
    if !MEANINGFUL_CODE.is_match(&excerpt) {
        return None;
    }
    let prose = SPACE.replace_all(text.trim_matches(space), " ");
    Some(
        prose
            .strip_suffix('.')
            .unwrap_or(&prose)
            .trim_end()
            .to_owned(),
    )
}

fn space(c: char) -> bool {
    c.is_whitespace() || c == '\u{feff}'
}
