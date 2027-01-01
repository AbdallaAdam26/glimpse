use super::prompt::Request;
use serde::Serialize;
use serde_json::Value;

const MAX_TEXT: usize = 1_600;
const MAX_STEPS: usize = 10;
const MAX_WATCH: usize = 5;
const MAX_LABEL: usize = 24;
const KINDS: [&str; 6] = ["do", "wait", "check", "repeat", "handle", "end"];

#[derive(Debug, PartialEq, Serialize)]
pub struct Explanation {
    summary: String,
    fits: Option<String>,
    steps: Vec<Step>,
    watch: Vec<String>,
}

#[derive(Debug, PartialEq, Serialize)]
struct Step {
    from: u32,
    to: u32,
    kind: &'static str,
    label: String,
    text: String,
    exit: Option<String>,
    detail: Option<String>,
}

fn clean(text: &str, limit: usize) -> Option<String> {
    let text: String = text
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .take(limit)
        .collect();
    let text = text.trim();
    (!text.is_empty()).then(|| text.to_owned())
}

/// Reads the reply leniently but keeps only what can be shown honestly:
/// steps that point outside the code they describe are dropped.
pub fn parse(reply: &str, request: &Request) -> Option<Explanation> {
    let start = reply.find('{')?;
    let end = reply.rfind('}')?;
    let value: Value = serde_json::from_str(reply.get(start..=end)?).ok()?;
    let inside = |line: u32| (request.from..=request.to).contains(&line);
    let list = |name: &str| value[name].as_array().cloned().unwrap_or_default();

    let steps = list("steps")
        .into_iter()
        .filter_map(|item| {
            let text = clean(item["text"].as_str()?, MAX_TEXT)?;
            let from = u32::try_from(item["from"].as_u64()?).ok()?;
            let to = item["to"]
                .as_u64()
                .and_then(|to| u32::try_from(to).ok())
                .unwrap_or(from);
            if !inside(from) || !inside(to) || from > to {
                return None;
            }
            let wanted = item["kind"].as_str().unwrap_or_default();
            let kind = KINDS.into_iter().find(|kind| *kind == wanted);
            let optional = |name: &str| item[name].as_str().and_then(|text| clean(text, MAX_TEXT));
            Some(Step {
                from,
                to,
                kind: kind.unwrap_or("do"),
                label: item["label"]
                    .as_str()
                    .and_then(|label| clean(label, MAX_LABEL))
                    .unwrap_or_else(|| "Step".into()),
                text,
                exit: optional("exit"),
                detail: optional("detail"),
            })
        })
        .take(MAX_STEPS)
        .collect();
    let watch = list("watch")
        .iter()
        .filter_map(|item| clean(item.as_str()?, MAX_TEXT))
        .take(MAX_WATCH)
        .collect();
    Some(Explanation {
        summary: clean(value["summary"].as_str()?, MAX_TEXT)?,
        fits: value["fits"]
            .as_str()
            .and_then(|text| clean(text, MAX_TEXT)),
        steps,
        watch,
    })
}

#[cfg(test)]
mod tests {
    use super::{super::prompt::sample, *};
    use serde_json::json;

    fn read(value: Value) -> Option<Explanation> {
        parse(&value.to_string(), &sample("a\nb\nc", true))
    }

    #[test]
    fn a_fenced_reply_with_extra_words_is_still_read() {
        let reply = "Here you go:\n```json\n{\"summary\": \"Adds `a`.\"}\n```";
        let result = parse(reply, &sample("a", false)).unwrap();
        assert_eq!(result.summary, "Adds `a`.");
        assert_eq!(result.fits, None);
        assert!(result.steps.is_empty());
    }

    #[test]
    fn replies_without_a_summary_are_refused() {
        assert_eq!(read(json!({"fits": "x"})), None);
        assert_eq!(read(json!({"summary": "  "})), None);
        assert_eq!(parse("Sorry, I can’t help.", &sample("a", false)), None);
        assert_eq!(parse("} {", &sample("a", false)), None);
    }

    #[test]
    fn steps_must_point_at_the_code_that_was_sent() {
        let result = read(json!({"summary": "x", "steps": [
            {"from": 10, "to": 11, "text": "First"},
            {"from": 12, "text": "Last"},
            {"from": 9, "to": 10, "text": "Before"},
            {"from": 11, "to": 13, "text": "After"},
            {"from": 12, "to": 10, "text": "Backwards"},
            {"text": "Nowhere"},
        ]}))
        .unwrap();
        let steps: Vec<_> = result.steps.iter().map(|s| (s.from, s.to)).collect();
        assert_eq!(steps, [(10, 11), (12, 12)]);
    }

    #[test]
    fn steps_keep_only_known_kinds_and_short_labels() {
        let result = read(json!({"summary": "x", "steps": [
            {"from": 10, "to": 10, "kind": "check", "label": "Look", "text": "a", "exit": "Stops.", "detail": " "},
            {"from": 11, "to": 11, "kind": "explode", "label": "l".repeat(90), "text": "b"},
            {"from": 12, "to": 12, "text": "c"},
        ]}))
        .unwrap();
        let [first, second, third] = &result.steps[..] else {
            panic!()
        };
        assert_eq!(
            (first.kind, first.exit.as_deref(), &first.detail),
            ("check", Some("Stops."), &None)
        );
        assert_eq!((second.kind, second.label.len()), ("do", MAX_LABEL));
        assert_eq!((third.kind, third.label.as_str()), ("do", "Step"));
    }
}
