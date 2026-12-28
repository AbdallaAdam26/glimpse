use super::INVALID;
use serde::{
    Deserialize, Deserializer, Serialize,
    de::{Error, MapAccess, Visitor},
};
use std::{collections::BTreeMap, fmt};

pub(super) const CODE_KEYS: &[&str] = &[
    "keyword",
    "function",
    "variable",
    "property",
    "type",
    "string",
    "number",
    "comment",
    "operator",
    "constant",
    "class",
    "parameter",
    "punctuation",
];

pub(super) type Styles = BTreeMap<String, TokenStyle>;

#[derive(Clone, Copy, Debug, Serialize, PartialEq, Eq)]
pub(super) struct TokenStyle {
    pub(super) bold: bool,
    pub(super) italic: bool,
}

pub(super) fn deserialize<'de, D: Deserializer<'de>>(input: D) -> Result<Option<Styles>, D::Error> {
    input.deserialize_map(StylesVisitor).map(Some)
}

struct StylesVisitor;

impl<'de> Visitor<'de> for StylesVisitor {
    type Value = Styles;

    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("a map of code token styles")
    }

    fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<Styles, M::Error> {
        let mut styles = Styles::new();
        while let Some(key) = map.next_key::<String>()? {
            if !CODE_KEYS.contains(&key.as_str()) || styles.contains_key(&key) {
                return Err(M::Error::custom(INVALID));
            }
            styles.insert(key, map.next_value()?);
        }
        Ok(styles)
    }
}

impl<'de> Deserialize<'de> for TokenStyle {
    fn deserialize<D: Deserializer<'de>>(input: D) -> Result<Self, D::Error> {
        input.deserialize_map(StyleVisitor)
    }
}

struct StyleVisitor;

impl<'de> Visitor<'de> for StyleVisitor {
    type Value = TokenStyle;

    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("an object with bold and italic booleans")
    }

    fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<TokenStyle, M::Error> {
        let mut bold = None;
        let mut italic = None;
        while let Some((key, value)) = map.next_entry::<String, bool>()? {
            match key.as_str() {
                "bold" if bold.is_none() => bold = Some(value),
                "italic" if italic.is_none() => italic = Some(value),
                _ => return Err(M::Error::custom(INVALID)),
            }
        }
        Ok(TokenStyle {
            bold: bold.ok_or_else(|| M::Error::custom(INVALID))?,
            italic: italic.ok_or_else(|| M::Error::custom(INVALID))?,
        })
    }
}
