use super::INVALID;
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(try_from = "u8")]
pub(super) struct EvidenceRows(u8);

impl Default for EvidenceRows {
    fn default() -> Self {
        Self(5)
    }
}

impl TryFrom<u8> for EvidenceRows {
    type Error = &'static str;

    fn try_from(value: u8) -> Result<Self, Self::Error> {
        match value {
            0 | 3 | 5 | 10 => Ok(Self(value)),
            _ => Err(INVALID),
        }
    }
}
