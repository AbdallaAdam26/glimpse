use super::{INVALID, is_default, typography::from_string};
use serde::{
    Deserialize, Deserializer, Serialize,
    de::{Error, MapAccess, Visitor, value::MapAccessDeserializer},
};
use std::{collections::BTreeMap, fmt};

#[derive(Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum CursorStyle {
    #[default]
    #[serde(skip)]
    Standard,
    Wide,
    Underline,
}

#[derive(Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct ReaderDisplay {
    wrap: bool,
    line_numbers: String,
    active_line: bool,
    whitespace: String,
    #[serde(
        default,
        deserialize_with = "from_string",
        skip_serializing_if = "is_default"
    )]
    cursor_style: CursorStyle,
    #[serde(
        default,
        deserialize_with = "reading_width",
        skip_serializing_if = "Option::is_none"
    )]
    reading_width: Option<u8>,
    #[serde(
        default,
        deserialize_with = "tab_widths",
        skip_serializing_if = "BTreeMap::is_empty"
    )]
    tab_widths: BTreeMap<String, u8>,
}

impl Default for ReaderDisplay {
    fn default() -> Self {
        Self {
            wrap: false,
            line_numbers: "absolute".into(),
            active_line: true,
            whitespace: "off".into(),
            cursor_style: CursorStyle::default(),
            reading_width: None,
            tab_widths: BTreeMap::new(),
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

fn reading_width<'de, D: Deserializer<'de>>(input: D) -> Result<Option<u8>, D::Error> {
    match u8::deserialize(input)? {
        width @ (80 | 100 | 120) => Ok(Some(width)),
        _ => Err(D::Error::custom(INVALID)),
    }
}

fn tab_widths<'de, D: Deserializer<'de>>(input: D) -> Result<BTreeMap<String, u8>, D::Error> {
    input.deserialize_map(TabWidthsVisitor)
}

struct TabWidthsVisitor;

impl<'de> Visitor<'de> for TabWidthsVisitor {
    type Value = BTreeMap<String, u8>;

    fn expecting(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
        formatter.write_str("an object of tab widths of 2, 4 or 8")
    }

    fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<Self::Value, M::Error> {
        let mut widths = BTreeMap::new();
        while let Some((key, width)) = map.next_entry::<String, u8>()? {
            if !matches!(
                key.as_str(),
                "default" | "javascript" | "typescript" | "python" | "rust"
            ) || !matches!(width, 2 | 4 | 8)
                || widths.insert(key, width).is_some()
            {
                return Err(M::Error::custom(INVALID));
            }
        }
        Ok(widths)
    }
}
