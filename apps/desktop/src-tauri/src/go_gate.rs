#[cfg(test)]
mod tests;

use crate::{
    consent::{Consent, Lease, Scope},
    providers::{
        Capability, Provider, Selection,
        go::{self, Access, Block, MessageError, Policy, Usage},
    },
    reviewed_selection::ReviewedSelection,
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

#[derive(Debug, PartialEq, Eq)]
pub enum Error {
    Blocked(Block),
    InvalidSelection,
    StaleSelection,
    Message(MessageError),
    WrongCandidate,
}

pub struct Pending<'a> {
    lease: Lease,
    reviewed: ReviewedSelection<'a>,
}

pub fn prepare<'a>(
    current: Current<'_>,
    lease: Lease,
    selection: Selection<'a>,
    now_ms: u64,
) -> Result<(String, Pending<'a>), Error> {
    current
        .check_selection(&lease, now_ms)
        .map_err(Error::Blocked)?;
    let body = go::prepare_body(&selection).ok_or(Error::InvalidSelection)?;
    let reviewed = ReviewedSelection::new(&selection);
    Ok((body, Pending { lease, reviewed }))
}

impl Pending<'_> {
    pub fn cancel(&self) {
        self.lease.cancel();
    }

    pub fn accept(
        self,
        current: Current<'_>,
        selection: Selection<'_>,
        now_ms: u64,
        http_status: u16,
        body: &[u8],
    ) -> Result<String, Error> {
        current
            .check_selection(&self.lease, now_ms)
            .map_err(Error::Blocked)?;
        if !self.reviewed.matches(&selection) {
            return Err(Error::StaleSelection);
        }
        let candidate = go::parse_message(http_status, body).map_err(Error::Message)?;
        if !self.reviewed.matches_candidate(&candidate) {
            return Err(Error::WrongCandidate);
        }
        Ok(candidate)
    }
}
