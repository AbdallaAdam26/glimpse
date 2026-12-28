use super::chatgpt::PlanPermission;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Provider {
    ChatGpt,
    Claude,
    OpenCode,
    OpenCodeGo,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Capability {
    DirectPlanPreview,
    ApiOrCloud,
    ConfiguredAcp,
    GoPlanPreview,
}

impl Provider {
    pub fn capability(self) -> Capability {
        match self {
            Self::ChatGpt => Capability::DirectPlanPreview,
            Self::Claude => Capability::ApiOrCloud,
            Self::OpenCode => Capability::ConfiguredAcp,
            Self::OpenCodeGo => Capability::GoPlanPreview,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum Policy {
    #[default]
    Disabled,
    ChatGptSelectionOnly,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum Identity {
    #[default]
    Unknown,
    Verified,
    Revoked,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum Eligibility {
    #[default]
    Unknown,
    Eligible,
    Ineligible,
    LimitReached,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum Billing {
    #[default]
    Unknown,
    IncludedOnly,
    CreditsPossible,
    MeteredApi,
}

#[derive(Debug, Default)]
pub struct Access {
    pub workspace_consent: bool,
    pub identity: Identity,
    pub permission: PlanPermission,
    pub eligibility: Eligibility,
    pub billing: Billing,
}

#[derive(Debug, Eq, PartialEq)]
pub enum Block {
    Disabled,
    UnsupportedProvider,
    ConsentRequired,
    Revoked,
    UnverifiedIdentity,
    PermissionRequired,
    EligibilityUnknown,
    Ineligible,
    LimitReached,
    BillingNotIncluded,
}

#[derive(Debug, Eq, PartialEq)]
pub struct ResponsesRequirements(());

impl Policy {
    pub fn preflight_selection(
        self,
        provider: Provider,
        access: Access,
    ) -> Result<ResponsesRequirements, Block> {
        if self == Self::Disabled {
            return Err(Block::Disabled);
        }
        if provider != Provider::ChatGpt {
            return Err(Block::UnsupportedProvider);
        }
        if !access.workspace_consent {
            return Err(Block::ConsentRequired);
        }
        if access.identity == Identity::Revoked || access.permission == PlanPermission::Revoked {
            return Err(Block::Revoked);
        }
        if access.identity != Identity::Verified {
            return Err(Block::UnverifiedIdentity);
        }
        if access.permission != PlanPermission::Granted {
            return Err(Block::PermissionRequired);
        }
        match access.eligibility {
            Eligibility::Unknown => return Err(Block::EligibilityUnknown),
            Eligibility::Ineligible => return Err(Block::Ineligible),
            Eligibility::LimitReached => return Err(Block::LimitReached),
            Eligibility::Eligible => {}
        }
        if access.billing != Billing::IncludedOnly {
            return Err(Block::BillingNotIncluded);
        }
        Ok(ResponsesRequirements(()))
    }
}
