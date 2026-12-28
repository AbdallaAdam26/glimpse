use super::INVALID;
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(try_from = "u8")]
pub(super) struct PreviewLines(u8);

impl Default for PreviewLines {
    fn default() -> Self {
        Self(3)
    }
}

impl TryFrom<u8> for PreviewLines {
    type Error = &'static str;

    fn try_from(value: u8) -> Result<Self, Self::Error> {
        match value {
            1..=5 => Ok(Self(value)),
            _ => Err(INVALID),
        }
    }
}
