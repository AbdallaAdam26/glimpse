use super::INVALID;
use serde::{
    Deserialize, Deserializer, Serialize,
    de::{Error, MapAccess, Visitor, value::MapAccessDeserializer},
};
use std::fmt;

#[derive(Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct ReaderDisplay {
    wrap: bool,
    line_numbers: String,
    active_line: bool,
    whitespace: String,
}

impl Default for ReaderDisplay {
    fn default() -> Self {
        Self {
            wrap: false,
            line_numbers: "absolute".into(),
            active_line: true,
            whitespace: "off".into(),
        }
    }
}

impl ReaderDisplay {
    pub(super) fn is_default(&self) -> bool {
        self == &Self::default()
    }
}

pub(super) fn deserialize<'de, D: Deserializer<'de>>(input: D) -> Result<ReaderDisplay, D::Error> {
    input.deserialize_map(DisplayVisitor)
}

struct DisplayVisitor;

impl<'de> Visitor<'de> for DisplayVisitor {
    type Value = ReaderDisplay;

    fn expecting(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
        formatter.write_str("a complete reader display object")
    }

    fn visit_map<M: MapAccess<'de>>(self, map: M) -> Result<Self::Value, M::Error> {
        let display = ReaderDisplay::deserialize(MapAccessDeserializer::new(map))?;
        if !matches!(
            display.line_numbers.as_str(),
            "absolute" | "relative" | "off"
        ) || !matches!(display.whitespace.as_str(), "off" | "trailing" | "all")
        {
            return Err(M::Error::custom(INVALID));
        }
        Ok(display)
    }
}
