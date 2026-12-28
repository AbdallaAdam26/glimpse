use super::output::{Item, matches_snapshot};
use super::{StreamError, events::Event};
use StreamError::InvalidEvent;

const MAX_REASONING_ITEMS: usize = 8;

#[derive(Default, PartialEq)]
enum Stage {
    #[default]
    Start,
    Created,
    Reasoning(String),
    Message,
    Text,
    TextDone,
    PartDone,
    MessageDone,
    Completed,
}

#[derive(Default)]
pub(super) struct Response {
    stage: Stage,
    sequence: Option<u64>,
    response_id: String,
    reasoning_ids: Vec<String>,
    message_id: String,
    text: String,
    units: usize,
}

impl Response {
    pub(super) fn event(&mut self, name: Option<&str>, data: &str) -> Result<(), StreamError> {
        use Stage::*;
        if !data.trim_start().starts_with('{') {
            return Err(InvalidEvent);
        }
        let e: Event = serde_json::from_str(data).map_err(|_| InvalidEvent)?;
        let index = self.reasoning_ids.len() as u64;
        if name.is_some_and(|n| n != e.kind)
            || self
                .sequence
                .is_some_and(|n| n.checked_add(1) != Some(e.sequence_number))
            || !e.single_payload()
            || e.output_index.is_some_and(|i| i != index)
            || e.content_index.is_some_and(|i| i != 0)
            || e.item_id.as_ref().is_some_and(|id| id != &self.message_id)
        {
            return Err(InvalidEvent);
        }
        self.sequence = Some(e.sequence_number);
        let part =
            e.output_index == Some(index) && e.content_index == Some(0) && e.item_id.is_some();
        self.stage = match (&self.stage, e.kind.as_str()) {
            (Start, "response.created") | (Created, "response.in_progress") => {
                let r = e.response.ok_or(InvalidEvent)?;
                if !r.valid()
                    || r.status != "in_progress"
                    || !self.reasoning_ids.is_empty()
                    || !r.output.is_empty()
                    || (self.stage == Created && self.response_id != r.id)
                {
                    return Err(InvalidEvent);
                }
                self.response_id = r.id;
                Created
            }
            (Created, "response.output_item.added") if e.output_index == Some(index) => {
                match e.item.ok_or(InvalidEvent)? {
                    Item::Reasoning(r)
                        if r.valid("in_progress")
                            && self.reasoning_ids.len() < MAX_REASONING_ITEMS
                            && !self.reasoning_ids.contains(&r.id) =>
                    {
                        Reasoning(r.id)
                    }
                    Item::Message(m)
                        if m.assistant()
                            && m.status == "in_progress"
                            && m.content.is_empty()
                            && !self.reasoning_ids.contains(&m.id) =>
                    {
                        self.message_id = m.id;
                        Message
                    }
                    _ => return Err(InvalidEvent),
                }
            }
            (Reasoning(id), "response.output_item.done")
                if e.output_index == Some(index)
                    && e.item
                        .as_ref()
                        .is_some_and(|item| item.completed_reasoning(id)) =>
            {
                self.reasoning_ids.push(id.clone());
                Created
            }
            (Message, "response.content_part.added")
                if part && e.part.as_ref().is_some_and(|p| p.matches("")) =>
            {
                Text
            }
            (Text, "response.output_text.delta") if part => {
                let delta = e.delta.ok_or(InvalidEvent)?;
                self.units += delta.encode_utf16().count();
                if self.units > 8192 {
                    return Err(StreamError::LimitExceeded);
                }
                self.text.push_str(&delta);
                Text
            }
            (Text, "response.output_text.done")
                if part && !self.text.is_empty() && e.text.as_ref() == Some(&self.text) =>
            {
                TextDone
            }
            (TextDone, "response.content_part.done")
                if part && e.part.as_ref().is_some_and(|p| p.matches(&self.text)) =>
            {
                PartDone
            }
            (PartDone, "response.output_item.done")
                if e.output_index == Some(index)
                    && e.item
                        .is_some_and(|m| m.completed_message(&self.message_id, &self.text)) =>
            {
                MessageDone
            }
            (MessageDone, "response.completed") => {
                let r = e.response.ok_or(InvalidEvent)?;
                if !r.valid()
                    || r.status != "completed"
                    || r.id != self.response_id
                    || !matches_snapshot(
                        &r.output,
                        &self.reasoning_ids,
                        &self.message_id,
                        &self.text,
                    )
                {
                    return Err(InvalidEvent);
                }
                Completed
            }
            _ => return Err(InvalidEvent),
        };
        if e.response_id.is_some_and(|id| id != self.response_id) {
            return Err(InvalidEvent);
        }
        Ok(())
    }

    pub(super) fn finish(self) -> Result<String, StreamError> {
        if self.stage != Stage::Completed {
            return Err(StreamError::Interrupted);
        }
        if !serde_json::from_str::<serde_json::Value>(&self.text).is_ok_and(|v| v.is_object()) {
            return Err(StreamError::InvalidCandidate);
        }
        Ok(self.text)
    }
}
