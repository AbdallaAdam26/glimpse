mod billing;
mod catalog;
pub mod cli;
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
pub(crate) use transport::message_sender;
pub use transport::{TransportError, fetch_catalog, fetch_usage, valid_key};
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
    ProviderManaged,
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
    ProviderManaged,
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
        let managed = access.coverage == Coverage::ProviderManaged
            && access.balance_fallback == BalanceFallback::ProviderManaged;
        if access.coverage != Coverage::Covered && !managed {
            return Err(Block::CoverageUnverified);
        }
        if access.privacy != Privacy::Approved {
            return Err(Block::PrivacyUnverified);
        }
        if !matches!(
            access.balance_fallback,
            BalanceFallback::Prevented | BalanceFallback::ProviderManaged
        ) {
            return Err(Block::BalanceRisk);
        }
        usage.ok_or(Block::UsageUnknown)?.check(now_ms, managed)
    }
}
