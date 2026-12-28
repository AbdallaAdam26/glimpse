use serde::{Deserialize, Deserializer, Serialize, de::IntoDeserializer};

#[derive(Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub(super) enum FontFamily {
    #[default]
    System,
    Menlo,
    Monaco,
    Courier,
}

#[derive(Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub(super) enum LineSpacing {
    Compact,
    #[default]
    Standard,
    Relaxed,
}

pub(super) fn from_string<'de, D, T>(input: D) -> Result<T, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(String::deserialize(input)?.into_deserializer())
}
