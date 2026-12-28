#[cfg(test)]
mod tests;

use crate::{
    consent::{Consent, Lease, Scope},
    providers::{
        Access, Block, Capability, CatalogModel, Policy, PreparationError, PreparedRequest,
        Provider, ResponseStream, ResponsesRequirements, Selection, StreamError,
    },
    reviewed_selection::ReviewedSelection,
};

const DESTINATION: &str = "https://api.openai.com/v1/responses";

pub fn scope(verified_workspace_id: &str) -> Option<Scope> {
    Scope::new(
        verified_workspace_id,
        Provider::ChatGpt,
        Capability::DirectPlanPreview,
        DESTINATION,
    )
}

#[derive(Debug, PartialEq, Eq)]
pub enum Error {
    Scope,
    Blocked(Block),
    Preparation(PreparationError),
    Stream(StreamError),
    StaleSelection,
    WrongCandidate,
}

pub struct Current<'a> {
    pub verified_workspace_id: &'a str,
    pub consent: &'a Consent,
    pub policy: Policy,
    pub access: Access,
}

impl Current<'_> {
    fn authorize(mut self, lease: &Lease) -> Result<ResponsesRequirements, Error> {
        let current = scope(self.verified_workspace_id).ok_or(Error::Scope)?;
        self.access.workspace_consent = self.consent.valid(lease, &current);
        self.policy
            .preflight_selection(Provider::ChatGpt, self.access)
            .map_err(Error::Blocked)
    }
}

pub struct Pending<'a> {
    lease: Lease,
    reviewed: ReviewedSelection<'a>,
    stream: ResponseStream,
}

pub fn prepare<'a>(
    current: Current<'_>,
    lease: Lease,
    model: &str,
    catalog: &[CatalogModel<'_>],
    selection: Selection<'a>,
) -> Result<(PreparedRequest, Pending<'a>), Error> {
    let requirements = current.authorize(&lease)?;
    let reviewed = ReviewedSelection::new(&selection);
    let request = requirements
        .prepare(model, catalog, selection)
        .map_err(Error::Preparation)?;
    if request.url() != DESTINATION || request.method() != "POST" {
        return Err(Error::Scope);
    }
    let pending = Pending {
        lease,
        reviewed,
        stream: ResponseStream::default(),
    };
    Ok((request, pending))
}

impl Pending<'_> {
    pub fn push(&mut self, bytes: &[u8]) -> Result<(), StreamError> {
        self.stream.push(bytes)
    }

    pub fn cancel(&mut self) {
        self.lease.cancel();
        self.stream.cancel();
    }

    pub fn accept(self, current: Current<'_>, selection: Selection<'_>) -> Result<String, Error> {
        current.authorize(&self.lease)?;
        if !self.reviewed.matches(&selection) {
            return Err(Error::StaleSelection);
        }
        let candidate = self.stream.finish().map_err(Error::Stream)?;
        if !self.reviewed.matches_candidate(&candidate) {
            return Err(Error::WrongCandidate);
        }
        Ok(candidate)
    }
}
