use super::{
    billing,
    json::{object, unique_object},
};
use serde::Deserialize;
use serde_json::value::RawValue;

pub(super) const MAX_BYTES: usize = 64 * 1024;
const MAX_TEXT_UNITS: usize = 8192;

#[derive(Debug, Eq, PartialEq)]
pub enum MessageError {
    HttpStatus,
    TooLarge,
    InvalidEnvelope,
    WrongModel,
    Incomplete,
    BillingUnverified,
    InvalidCandidate,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Message<'a> {
    id: String,
    #[serde(rename = "type")]
    kind: String,
    role: String,
    model: String,
    stop_reason: String,
    #[serde(rename = "stop_sequence")]
    _stop_sequence: (),
    #[serde(default, rename = "stop_details")]
    _stop_details: (),
    #[serde(default, rename = "diagnostics")]
    _diagnostics: (),
    #[serde(default, rename = "container")]
    _container: (),
    #[serde(borrow)]
    content: Vec<&'a RawValue>,
    usage: &'a RawValue,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Text {
    #[serde(rename = "type")]
    kind: String,
    text: String,
    #[serde(default, rename = "citations")]
    _citations: Option<[(); 0]>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Thinking {
    #[serde(rename = "type")]
    kind: String,
    signature: String,
    #[serde(rename = "thinking")]
    _thinking: String,
}

fn final_text(content: &[&RawValue]) -> Option<Text> {
    let text = match content {
        [text] => text,
        [prefix, text] => {
            let thinking: Thinking = object(prefix.get())?;
            if thinking.kind != "thinking" || thinking.signature.trim().is_empty() {
                return None;
            }
            text
        }
        _ => return None,
    };
    object(text.get())
}

pub fn parse_message(http_status: u16, body: &[u8]) -> Result<String, MessageError> {
    use MessageError::*;
    if http_status != 200 {
        return Err(HttpStatus);
    }
    if body.len() > MAX_BYTES {
        return Err(TooLarge);
    }
    let json = std::str::from_utf8(body).map_err(|_| InvalidEnvelope)?;
    if !unique_object(json) {
        return Err(InvalidEnvelope);
    }
    let message: Message = object(json).ok_or(InvalidEnvelope)?;
    if message.kind != "message"
        || message.role != "assistant"
        || !(1..=256).contains(&message.id.len())
        || !message.id.bytes().all(|b| b.is_ascii_graphic())
    {
        return Err(InvalidEnvelope);
    }
    if message.model != super::MODEL {
        return Err(WrongModel);
    }
    if message.stop_reason != "end_turn" {
        return Err(Incomplete);
    }
    let block: Text = final_text(&message.content).ok_or(InvalidEnvelope)?;
    if block.kind != "text" {
        return Err(InvalidEnvelope);
    }
    if !billing::reported_go_usage(message.usage.get()) {
        return Err(BillingUnverified);
    }
    if block.text.encode_utf16().count() > MAX_TEXT_UNITS {
        return Err(TooLarge);
    }
    if !unique_object(&block.text) {
        return Err(InvalidCandidate);
    }
    Ok(block.text)
}
