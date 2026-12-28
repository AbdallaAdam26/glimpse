#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum PlanPermission {
    #[default]
    Unknown,
    Missing,
    Revoked,
    Granted,
}

impl PlanPermission {
    pub fn from_granted_scopes(scopes: &str) -> Self {
        if scopes.is_empty() || !scopes.split(' ').all(valid_scope) {
            return Self::Unknown;
        }
        if scopes
            .split(' ')
            .any(|scope| scope == "chatgpt.tokens.use.direct")
        {
            Self::Granted
        } else {
            Self::Missing
        }
    }
}

fn valid_scope(scope: &str) -> bool {
    !scope.is_empty()
        && scope
            .bytes()
            .all(|byte| matches!(byte, b'!' | b'#'..=b'[' | b']'..=b'~'))
}

#[derive(Debug, Eq, PartialEq)]
pub struct ResponsesRequirements {
    pub method: &'static str,
    pub url: &'static str,
    pub store: bool,
    pub stream: bool,
}

impl ResponsesRequirements {
    pub(super) fn direct() -> Self {
        Self {
            method: "POST",
            url: "https://api.openai.com/v1/responses",
            store: false,
            stream: true,
        }
    }
}

impl super::policy::Eligibility {
    pub fn from_chatgpt_failure(code: &str) -> Self {
        match code {
            "subscription_sharing_user_not_eligible" => Self::Ineligible,
            "subscription_sharing_usage_limit_exceeded" => Self::LimitReached,
            _ => Self::Unknown,
        }
    }
}
