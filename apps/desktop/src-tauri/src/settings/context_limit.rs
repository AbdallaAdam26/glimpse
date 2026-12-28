use super::INVALID;
use serde::{Deserialize, Serialize};

#[derive(Debug, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(try_from = "u8")]
pub(super) struct ContextLimit(u8);

impl ContextLimit {
    pub(super) fn is_off(&self) -> bool {
        self.0 == 0
    }
}

impl TryFrom<u8> for ContextLimit {
    type Error = &'static str;

    fn try_from(value: u8) -> Result<Self, Self::Error> {
        match value {
            0 | 8 | 32 | 128 => Ok(Self(value)),
            _ => Err(INVALID),
        }
    }
}
