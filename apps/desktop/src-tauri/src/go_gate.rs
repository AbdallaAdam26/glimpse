mod exchange;
pub use exchange::{Client, Dispatch, Reply, TransportFailure};

#[cfg(test)]
mod tests;

use crate::{
    consent::{Consent, Lease, Scope},
    providers::{
        Capability, Provider, Selection,
        go::{
            self, Block, BoundAccess, BoundCatalog, BoundUsage, MessageError, Policy, Session,
            SessionId,
        },
    },
    reviewed_selection::ReviewedSelection,
};

pub fn cli_scope(workspace_id: &str) -> Option<Scope> {
    Scope::new(
        workspace_id,
        Provider::OpenCodeGo,
        Capability::GoPlanPreview,
        "opencode-go/qwen3.8-flash",
    )
}

pub fn valid_cli_candidate(selection: &Selection<'_>, candidate: &str) -> bool {
    ReviewedSelection::new(selection).matches_candidate(candidate)
}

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
    pub session: &'a Session,
    pub access: &'a BoundAccess,
    pub usage: Option<&'a BoundUsage>,
    pub catalog: Option<&'a BoundCatalog>,
}

impl Current<'_> {
    pub fn check_selection(
        self,
        expected: &SessionId,
        lease: &Lease,
        now_ms: u64,
    ) -> Result<(), Error> {
        let consent = scope(self.verified_workspace_id)
            .is_some_and(|current| self.consent.valid(lease, &current));
        self.policy
            .check_bound_selection(
                self.session,
                expected,
                self.access,
                self.usage,
                consent,
                now_ms,
            )
            .map_err(Error::Blocked)?;
        if !self
            .catalog
            .is_some_and(|catalog| self.session.catalog_current(expected, catalog, now_ms))
        {
            return Err(Error::CatalogUnavailable);
        }
        Ok(())
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum Error {
    Blocked(Block),
    CatalogUnavailable,
    InvalidSelection,
    StaleSelection,
    Message(MessageError),
    WrongCandidate,
}

pub struct Pending<'a> {
    expected: SessionId,
    lease: Lease,
    reviewed: ReviewedSelection<'a>,
    body: String,
}

pub fn prepare<'a>(
    current: Current<'_>,
    expected: &SessionId,
    lease: Lease,
    selection: Selection<'a>,
    now_ms: u64,
) -> Result<(String, Pending<'a>), Error> {
    let pending = Pending::prepare(current, expected, lease, selection, now_ms)?;
    Ok((pending.body.clone(), pending))
}

impl<'a> Pending<'a> {
    pub fn prepare(
        current: Current<'_>,
        expected: &SessionId,
        lease: Lease,
        selection: Selection<'a>,
        now_ms: u64,
    ) -> Result<Self, Error> {
        current.check_selection(expected, &lease, now_ms)?;
        let body = go::prepare_body(&selection).ok_or(Error::InvalidSelection)?;
        Ok(Self {
            expected: expected.clone(),
            lease,
            reviewed: ReviewedSelection::new(&selection),
            body,
        })
    }

    pub fn cancel(&self) {
        self.lease.cancel();
    }

    pub fn recheck(
        &self,
        current: Current<'_>,
        selection: &Selection<'_>,
        now_ms: u64,
    ) -> Result<(), Error> {
        current.check_selection(&self.expected, &self.lease, now_ms)?;
        if !self.reviewed.matches(selection) {
            return Err(Error::StaleSelection);
        }
        Ok(())
    }

    pub fn accept(
        self,
        current: Current<'_>,
        selection: Selection<'_>,
        now_ms: u64,
        http_status: u16,
        body: &[u8],
    ) -> Result<String, Error> {
        self.recheck(current, &selection, now_ms)?;
        let candidate = go::parse_message(http_status, body).map_err(Error::Message)?;
        if !self.reviewed.matches_candidate(&candidate) {
            return Err(Error::WrongCandidate);
        }
        Ok(candidate)
    }
}
