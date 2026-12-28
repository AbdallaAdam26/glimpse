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
    }
}
