pub mod portable;
mod styles;
pub mod vscode;

use super::storage;
use serde::{
    Deserialize, Deserializer, Serialize,
    de::{Error, MapAccess, Visitor},
};
use std::{collections::BTreeMap, fmt, path::Path};

const FILE: &str = "appearance.json";
const INVALID: &str = "Invalid appearance settings.";
const COLOR_ONLY_KEYS: &[&str] = &[
    "bg",
    "panel",
    "ink",
    "dim",
    "line",
    "accent",
    "selection",
    "explanation",
    "strength",
    "tradeoff",
    "diagramBg",
    "nodeBg",
    "nodeLabel",
    "connector",
    "activePath",
];

#[derive(Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Appearance {
    mode: String,
    dark: Palette,
    light: Palette,
    #[serde(
        default,
        deserialize_with = "styles::deserialize",
        skip_serializing_if = "Option::is_none"
    )]
    dark_styles: Option<styles::Styles>,
    #[serde(
        default,
        deserialize_with = "styles::deserialize",
        skip_serializing_if = "Option::is_none"
    )]
    light_styles: Option<styles::Styles>,
}

impl Default for Appearance {
    fn default() -> Self {
        Self {
            mode: "dark".into(),
            dark: Palette::default(),
            light: Palette::default(),
            dark_styles: None,
            light_styles: None,
        }
    }
}

impl Appearance {
    fn from_input(value: serde_json::Value) -> Result<Self, &'static str> {
        if !value.is_object() {
            return Err(INVALID);
        }
        serde_json::from_value::<Self>(value)
            .map_err(|_| INVALID)?
            .checked()
    }

    fn checked(self) -> Result<Self, &'static str> {
        match self.mode.as_str() {
            "dark" | "light" | "system" => Ok(self),
            _ => Err(INVALID),
        }
    }
}

#[derive(Debug, Default, Serialize, PartialEq, Eq)]
struct Palette(BTreeMap<String, String>);

impl<'de> Deserialize<'de> for Palette {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        deserializer.deserialize_map(PaletteVisitor)
    }
}

fn valid_color(color: &str) -> bool {
    color.len() == 7 && color.starts_with('#') && color[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

struct PaletteVisitor;

impl<'de> Visitor<'de> for PaletteVisitor {
    type Value = Palette;

    fn expecting(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
        formatter.write_str("a palette of #RRGGBB colors")
    }

    fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<Palette, M::Error> {
        let mut colors = BTreeMap::new();
        while let Some((key, color)) = map.next_entry::<String, String>()? {
            if !(COLOR_ONLY_KEYS.contains(&key.as_str())
                || styles::CODE_KEYS.contains(&key.as_str()))
                || !valid_color(&color)
                || colors.insert(key, color).is_some()
            {
                return Err(M::Error::custom(INVALID));
            }
        }
        Ok(Palette(colors))
    }
}

pub fn load(dir: &Path) -> Result<Appearance, &'static str> {
    storage::load::<Appearance>(dir, FILE, INVALID)?.checked()
}

pub fn save(dir: &Path, settings: serde_json::Value) -> Result<(), &'static str> {
    storage::save(dir, FILE, &Appearance::from_input(settings)?)
}

#[cfg(test)]
mod tests;
