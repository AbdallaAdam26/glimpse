use super::output::Item;
use crate::providers::chatgpt::MODEL;
use serde::Deserialize;
use serde_json::Value;

#[derive(Deserialize)]
pub(super) struct Event {
    #[serde(rename = "type")]
    pub kind: String,
    pub sequence_number: u64,
    pub response_id: Option<String>,
    pub response: Option<Snapshot>,
    pub item: Option<Item>,
    pub output_index: Option<u64>,
    pub content_index: Option<u64>,
    pub item_id: Option<String>,
    pub part: Option<Part>,
    pub delta: Option<String>,
    pub text: Option<String>,
    pub error: Option<Value>,
    pub refusal: Option<Value>,
}

impl Event {
    pub fn single_payload(&self) -> bool {
        let fields = [
            self.response.is_some(),
            self.item.is_some(),
            self.part.is_some(),
            self.delta.is_some(),
            self.text.is_some(),
        ];
        self.error.is_none()
            && self.refusal.is_none()
            && fields.into_iter().filter(|present| *present).count() == 1
    }
}

#[derive(Deserialize)]
pub(super) struct Snapshot {
    pub id: String,
    #[serde(flatten)]
    metadata: ResponseMetadata,
    pub status: String,
    pub error: Option<Value>,
    pub incomplete_details: Option<Value>,
    pub output: Vec<Item>,
}

#[derive(Deserialize)]
struct ResponseMetadata {
    object: String,
    model: String,
}

#[derive(Deserialize)]
pub(super) struct Message {
    pub id: String,
    pub role: String,
    pub phase: Option<String>,
    pub status: String,
    pub content: Vec<Part>,
}

#[derive(Deserialize)]
pub(super) struct Part {
    #[serde(rename = "type")]
    pub kind: String,
    pub text: String,
    pub refusal: Option<Value>,
    #[serde(default)]
    pub annotations: Vec<Value>,
}

impl Part {
    pub fn matches(&self, text: &str) -> bool {
        self.kind == "output_text"
            && self.text == text
            && self.refusal.is_none()
            && self.annotations.is_empty()
    }
}

impl Message {
    pub fn assistant(&self) -> bool {
        self.role == "assistant"
            && matches!(self.phase.as_deref(), None | Some("final_answer"))
            && valid_id(&self.id)
    }

    pub fn completed(&self, id: &str, text: &str) -> bool {
        self.assistant()
            && self.id == id
            && self.status == "completed"
            && matches!(&self.content[..], [part] if part.matches(text))
    }
}

impl Snapshot {
    pub fn valid(&self) -> bool {
        valid_id(&self.id)
            && self.metadata.object == "response"
            && self.metadata.model == MODEL
            && self.error.is_none()
            && self.incomplete_details.is_none()
    }
}

pub(super) fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 256 && id.bytes().all(|b| b.is_ascii_graphic())
}
