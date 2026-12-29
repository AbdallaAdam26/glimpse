use super::INVALID;
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(try_from = "u8")]
pub(super) struct ExplanationSize(u8);

impl Default for ExplanationSize {
    fn default() -> Self {
        Self(13)
    }
}

impl TryFrom<u8> for ExplanationSize {
    type Error = &'static str;

    fn try_from(value: u8) -> Result<Self, Self::Error> {
        match value {
            12..=20 => Ok(Self(value)),
            _ => Err(INVALID),
        }
    }
}
