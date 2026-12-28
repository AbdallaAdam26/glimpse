#[cfg(test)]
mod tests;

use crate::{
    consent::{Consent, Lease, Scope},
    providers::{
        Access, Block, Capability, CatalogModel, Policy, PreparationError, PreparedRequest,
        Provider, ResponseStream, ResponsesRequirements, Selection, StreamError,
    },
};

use std::borrow::Cow;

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

#[derive(serde::Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Target<'a> {
    #[serde(borrow)]
    request_id: Cow<'a, str>,
    revision: u64,
    from: u64,
    to: u64,
}

impl<'a> From<&Selection<'a>> for Target<'a> {
    fn from(selection: &Selection<'a>) -> Self {
        Self {
            request_id: Cow::Borrowed(selection.request_id),
            revision: selection.revision,
            from: selection.from,
            to: selection.to,
        }
    }
}

pub struct Pending<'a> {
    lease: Lease,
    target: Target<'a>,
    source: &'a str,
    first_line: u64,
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
    let pending = Pending {
        lease,
        target: Target::from(&selection),
        source: selection.source,
        first_line: selection.first_line,
        stream: ResponseStream::default(),
    };
    let request = requirements
        .prepare(model, catalog, selection)
        .map_err(Error::Preparation)?;
    if request.url() != DESTINATION || request.method() != "POST" {
        return Err(Error::Scope);
    }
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
        if !selection.complete
            || self.target != Target::from(&selection)
            || self.first_line != selection.first_line
            || self.source != selection.source
        {
            return Err(Error::StaleSelection);
        }
        let candidate = self.stream.finish().map_err(Error::Stream)?;
        if !serde_json::from_str::<Target<'_>>(&candidate).is_ok_and(|target| target == self.target)
        {
            return Err(Error::WrongCandidate);
        }
        Ok(candidate)
    }
}
