use super::events::{Message, valid_id};
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub(super) enum Item {
    Message(Message),
    Reasoning(Reasoning),
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Reasoning {
    pub id: String,
    status: Option<String>,
    #[serde(rename = "summary")]
    _summary: [(); 0],
    #[serde(rename = "content")]
    _content: Option<[(); 0]>,
    #[serde(rename = "encrypted_content")]
    _encrypted: Option<String>,
}

impl Reasoning {
    pub fn valid(&self, status: &str) -> bool {
        valid_id(&self.id) && self.status.as_deref().is_none_or(|s| s == status)
    }
}

impl Item {
    pub fn completed_message(&self, id: &str, text: &str) -> bool {
        matches!(self, Self::Message(m) if m.completed(id, text))
    }

    pub fn completed_reasoning(&self, id: &str) -> bool {
        matches!(self, Self::Reasoning(r) if r.valid("completed") && r.id == id)
    }
}

pub(super) fn matches_snapshot(
    output: &[Item],
    reasoning_ids: &[String],
    message_id: &str,
    text: &str,
) -> bool {
    let Some((message, prefix)) = output.split_last() else {
        return false;
    };
    prefix.len() == reasoning_ids.len()
        && prefix
            .iter()
            .zip(reasoning_ids)
            .all(|(item, id)| item.completed_reasoning(id))
        && message.completed_message(message_id, text)
}
