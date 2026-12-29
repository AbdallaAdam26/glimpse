mod billing;
mod catalog;
mod message;
mod request;
mod session;
mod timestamp;
mod transport;
mod usage;

use super::{Provider, json};
pub use message::{MessageError, parse_message};
pub use request::prepare_body;
pub use session::{BoundAccess, BoundCatalog, BoundUsage, Session, SessionId};
#[cfg_attr(not(test), allow(unused_imports))]
pub(crate) use transport::{TransportError, message_sender};
pub use usage::Usage;

const MODEL: &str = "qwen3.8-flash";

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum Policy {
    #[default]
    Disabled,
    SelectionOnly,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum Coverage {
    #[default]
    Unknown,
    Covered,
    Excluded,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum Privacy {
    #[default]
    Unknown,
    Approved,
    Denied,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum BalanceFallback {
    #[default]
    Unknown,
    Possible,
    Prevented,
}

#[derive(Default)]
pub struct Access {
    pub workspace_consent: bool,
    pub model_request_allowed: bool,
    pub coverage: Coverage,
    pub privacy: Privacy,
    pub balance_fallback: BalanceFallback,
}

#[derive(Debug, Eq, PartialEq)]
pub enum Block {
    Disabled,
    WrongProvider,
    ConsentRequired,
    PermissionRequired,
    CoverageUnverified,
    PrivacyUnverified,
    BalanceRisk,
    UsageUnknown,
    UsageStale,
    LimitReached,
}

impl Policy {
    pub fn check_selection(
        self,
        provider: Provider,
        access: Access,
        usage: Option<&Usage>,
        now_ms: u64,
    ) -> Result<(), Block> {
        if self == Self::Disabled {
            return Err(Block::Disabled);
        }
        if provider != Provider::OpenCodeGo {
            return Err(Block::WrongProvider);
        }
        if !access.workspace_consent {
            return Err(Block::ConsentRequired);
        }
        if !access.model_request_allowed {
            return Err(Block::PermissionRequired);
        }
        if access.coverage != Coverage::Covered {
            return Err(Block::CoverageUnverified);
        }
        if access.privacy != Privacy::Approved {
            return Err(Block::PrivacyUnverified);
        }
        if access.balance_fallback != BalanceFallback::Prevented {
            return Err(Block::BalanceRisk);
        }
        usage.ok_or(Block::UsageUnknown)?.check(now_ms)
    }
}
