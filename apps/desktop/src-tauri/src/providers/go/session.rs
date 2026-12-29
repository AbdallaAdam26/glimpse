use super::{Access, Block, Policy, Provider, Usage};
use std::sync::{Arc, Weak};

#[derive(Default)]
pub struct Session {
    active: Option<Arc<()>>,
}

#[derive(Clone)]
pub struct SessionId(Weak<()>);

pub struct BoundAccess {
    id: SessionId,
    facts: Access,
}

pub struct BoundUsage {
    id: SessionId,
    meters: Usage,
}

impl Session {
    #[must_use]
    pub fn begin(&mut self) -> SessionId {
        let active = self.active.insert(Arc::new(()));
        SessionId(Arc::downgrade(active))
    }

    pub fn revoke(&mut self) {
        self.active = None;
    }

    fn current(&self, id: &SessionId) -> bool {
        self.active
            .as_ref()
            .is_some_and(|active| id.0.ptr_eq(&Arc::downgrade(active)))
    }
}

impl SessionId {
    pub(super) fn is_active(&self) -> bool {
        self.0.strong_count() != 0
    }

    pub(super) fn same_active_session(&self, other: &Self) -> bool {
        self.0.ptr_eq(&other.0) && self.is_active()
    }

    pub fn bind_access(&self, facts: Access) -> BoundAccess {
        BoundAccess {
            id: self.clone(),
            facts,
        }
    }

    pub fn parse_usage(
        &self,
        http_status: u16,
        body: &[u8],
        observed_at_ms: u64,
    ) -> Result<BoundUsage, Block> {
        if !self.is_active() {
            return Err(Block::UsageUnknown);
        }
        Ok(BoundUsage {
            id: self.clone(),
            meters: Usage::parse(http_status, body, observed_at_ms)?,
        })
    }
}

impl Policy {
    pub fn check_bound_selection(
        self,
        session: &Session,
        expected: &SessionId,
        access: &BoundAccess,
        usage: Option<&BoundUsage>,
        workspace_consent: bool,
        now_ms: u64,
    ) -> Result<(), Block> {
        if self == Self::Disabled {
            return Err(Block::Disabled);
        }
        if !session.current(expected) || !expected.0.ptr_eq(&access.id.0) {
            return Err(Block::CoverageUnverified);
        }
        let usage = usage.filter(|u| expected.0.ptr_eq(&u.id.0));
        self.check_selection(
            Provider::OpenCodeGo,
            Access {
                workspace_consent,
                ..access.facts
            },
            usage.map(|u| &u.meters),
            now_ms,
        )
    }
}

pub struct BoundCatalog {
    id: SessionId,
    observed_at_ms: u64,
}

impl SessionId {
    pub fn parse_catalog(
        &self,
        http_status: u16,
        body: &[u8],
        observed_at_ms: u64,
    ) -> Option<BoundCatalog> {
        if observed_at_ms == 0 || !self.is_active() {
            return None;
        }
        super::catalog::available(http_status, body)?;
        Some(BoundCatalog {
            id: self.clone(),
            observed_at_ms,
        })
    }
}

impl Session {
    pub fn catalog_current(
        &self,
        expected: &SessionId,
        catalog: &BoundCatalog,
        now_ms: u64,
    ) -> bool {
        self.current(expected)
            && expected.0.ptr_eq(&catalog.id.0)
            && now_ms
                .checked_sub(catalog.observed_at_ms)
                .is_some_and(|age| age < 60_000)
    }
}
