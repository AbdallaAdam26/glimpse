#[cfg(test)]
mod tests;

use crate::{
    consent::{Consent, Lease, Scope},
    providers::{
        Capability, Provider,
        go::{Access, Block, Policy, Usage},
    },
};

pub fn scope(verified_workspace_id: &str) -> Option<Scope> {
    Scope::new(
        verified_workspace_id,
        Provider::OpenCodeGo,
        Capability::GoPlanPreview,
        "https://opencode.ai/inference/go/anthropic/v1/messages",
    )
}

pub struct Current<'a> {
    pub verified_workspace_id: &'a str,
    pub consent: &'a Consent,
    pub policy: Policy,
    pub access: Access,
    pub usage: Option<&'a Usage>,
}

impl Current<'_> {
    pub fn check_selection(mut self, lease: &Lease, now_ms: u64) -> Result<(), Block> {
        self.access.workspace_consent = scope(self.verified_workspace_id)
            .is_some_and(|current| self.consent.valid(lease, &current));
        self.policy
            .check_selection(Provider::OpenCodeGo, self.access, self.usage, now_ms)
    }
}
