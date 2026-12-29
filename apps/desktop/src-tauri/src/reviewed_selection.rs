use crate::providers::Selection;
use std::borrow::Cow;

#[derive(serde::Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Target<'a> {
    #[serde(borrow)]
    request_id: Cow<'a, str>,
    revision: u64,
    from: u64,
    to: u64,
}

impl<'a> From<&Selection<'a>> for Target<'a> {
    fn from(selection: &Selection<'a>) -> Self {
        Self {
            request_id: Cow::Borrowed(selection.request_id),
            revision: selection.revision,
            from: selection.from,
            to: selection.to,
        }
    }
}

pub(crate) struct ReviewedSelection<'a> {
    target: Target<'a>,
    source: &'a str,
    first_line: u64,
}

impl<'a> ReviewedSelection<'a> {
    pub(crate) fn new(selection: &Selection<'a>) -> Self {
        Self {
            target: Target::from(selection),
            source: selection.source,
            first_line: selection.first_line,
        }
    }

    pub(crate) fn matches(&self, selection: &Selection<'_>) -> bool {
        selection.complete
            && self.target == Target::from(selection)
            && self.first_line == selection.first_line
            && self.source == selection.source
    }

    pub(crate) fn matches_candidate(&self, candidate: &str) -> bool {
        serde_json::from_str::<Target<'_>>(candidate).is_ok_and(|target| target == self.target)
            && crate::providers::valid_evidence(candidate, self.source, self.target.from)
    }
}

#[cfg(test)]
pub(crate) mod fixtures {
    use super::Selection;
    use serde_json::{Value, json};

    pub(crate) fn fixture() -> Value {
        serde_json::from_str(include_str!("../tests/fixtures/selection.json")).unwrap()
    }

    pub(crate) fn selection(fixture: &Value) -> Selection<'_> {
        let answer = &fixture["answer"];
        Selection {
            request_id: answer["requestId"].as_str().unwrap(),
            revision: answer["revision"].as_u64().unwrap(),
            from: answer["from"].as_u64().unwrap(),
            to: answer["to"].as_u64().unwrap(),
            first_line: fixture["firstLine"].as_u64().unwrap(),
            complete: true,
            source: fixture["source"].as_str().unwrap(),
        }
    }

    pub(crate) fn check_evidence<E: PartialEq + std::fmt::Debug>(
        answer: &Value,
        wrong: E,
        accept: impl Fn(&Value) -> Result<String, E>,
    ) {
        assert_eq!(accept(answer), Ok(answer.to_string()));
        let cases = [
            ("/behavior", 91, 92),
            ("/strengths/0", 45, 65),
            ("/tradeoffs/0", 78, 93),
            ("/behavior", 19, 45),
            ("/tradeoffs/0", 78, 78),
        ];
        for (claim, from, to) in cases {
            let mut changed = answer.clone();
            let evidence = changed.pointer_mut(claim).unwrap();
            evidence["from"] = json!(from);
            evidence["to"] = json!(to);
            assert_eq!(
                accept(&changed).as_ref().err(),
                Some(&wrong),
                "{claim} {from}..{to}"
            );
        }
    }
}
