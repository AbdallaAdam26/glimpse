use super::INVALID;
use serde::{
    Deserialize, Deserializer, Serialize,
    de::{Error, MapAccess, Visitor, value::MapAccessDeserializer},
};
use std::fmt;

#[derive(Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct ReadingKeys {
    outline: char,
    summary: char,
    preview: char,
    source: char,
    next_block: char,
    previous_block: char,
    browse_blocks: char,
}

impl Default for ReadingKeys {
    fn default() -> Self {
        Self {
            outline: '1',
            summary: '2',
            preview: '3',
            source: '4',
            next_block: 'j',
            previous_block: 'k',
            browse_blocks: 'b',
        }
    }
}

pub(super) fn deserialize<'de, D: Deserializer<'de>>(input: D) -> Result<ReadingKeys, D::Error> {
    input.deserialize_map(KeysVisitor)
}

struct KeysVisitor;

impl<'de> Visitor<'de> for KeysVisitor {
    type Value = ReadingKeys;

    fn expecting(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
        formatter.write_str("a complete reading shortcut object")
    }

    fn visit_map<M: MapAccess<'de>>(self, map: M) -> Result<Self::Value, M::Error> {
        let keys = ReadingKeys::deserialize(MapAccessDeserializer::new(map))?;
        let values = [
            keys.outline,
            keys.summary,
            keys.preview,
            keys.source,
            keys.next_block,
            keys.previous_block,
            keys.browse_blocks,
        ];
        for (index, key) in values.iter().enumerate() {
            if !(key.is_ascii_lowercase() || key.is_ascii_digit()) || values[..index].contains(key)
            {
                return Err(M::Error::custom(INVALID));
            }
        }
        Ok(keys)
    }
}
