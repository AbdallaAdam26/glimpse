mod markdown;
pub(super) use markdown::render;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::HashSet,
    io::{self, Error},
};

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Note {
    id: String,
    kind: String,
    body: String,
    anchor: Anchor,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Anchor {
    line: u32,
    excerpt: String,
    symbol: String,
    fingerprint: String,
}

pub(super) fn invalid() -> Error {
    Error::other("Invalid notes data.")
}

fn hex(byte: u8) -> bool {
    byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte)
}

fn uuid_v4(id: &str) -> bool {
    id.len() == 36
        && id.bytes().enumerate().all(|(index, byte)| match index {
            8 | 13 | 18 | 23 => byte == b'-',
            14 => byte == b'4',
            19 => matches!(byte, b'8' | b'9' | b'a' | b'b'),
            _ => hex(byte),
        })
}

pub(super) fn shape(value: &Value) -> io::Result<()> {
    let items = value.as_array().ok_or_else(invalid)?;
    if items.len() > 200 || items.iter().any(|item| !item["anchor"].is_object()) {
        return Err(invalid());
    }
    Ok(())
}

pub(super) fn input(value: Value) -> io::Result<Vec<Note>> {
    shape(&value)?;
    let notes: Vec<Note> = serde_json::from_value(value).map_err(|_| invalid())?;
    validate(&notes)?;
    Ok(notes)
}

pub(super) fn validate(notes: &[Note]) -> io::Result<()> {
    if notes.len() > 200 {
        return Err(invalid());
    }
    let mut ids = HashSet::new();
    for note in notes {
        let a = &note.anchor;
        if !uuid_v4(&note.id)
            || !ids.insert(&note.id)
            || !matches!(note.kind.as_str(), "note" | "question" | "bookmark")
            || note.body.chars().count() > 4000
            || a.line == 0
            || a.excerpt.chars().count() > 240
            || a.excerpt.contains([
                '\r', '\n', '\u{b}', '\u{c}', '\u{85}', '\u{2028}', '\u{2029}',
            ])
            || a.symbol.chars().count() > 128
            || !(8..=64).contains(&a.fingerprint.len())
            || !a.fingerprint.bytes().all(hex)
        {
            return Err(invalid());
        }
    }
    Ok(())
}
