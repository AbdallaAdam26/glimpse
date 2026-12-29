use crate::providers::{Capability, Provider};
use std::sync::{
    Arc, Weak,
    atomic::{AtomicBool, Ordering},
};

#[derive(Clone, PartialEq, Eq)]
pub struct Scope {
    workspace_id: String,
    provider: Provider,
    capability: Capability,
    destination: String,
}

impl Scope {
    pub fn new(
        verified_workspace_id: &str,
        provider: Provider,
        capability: Capability,
        destination: &str,
    ) -> Option<Self> {
        if provider.capability() != capability
            || [verified_workspace_id, destination].iter().any(|value| {
                value.is_empty() || value.trim() != *value || value.chars().any(char::is_control)
            })
        {
            return None;
        }
        Some(Self {
            workspace_id: verified_workspace_id.into(),
            provider,
            capability,
            destination: destination.into(),
        })
    }
}

#[derive(Default)]
pub struct Consent {
    generation: Option<Arc<Scope>>,
    granted: bool,
}

pub struct Review(Weak<Scope>);

pub struct Lease {
    generation: Weak<Scope>,
    cancelled: AtomicBool,
}

impl Lease {
    pub(crate) fn is_cancelled(&self) -> bool {
        self.cancelled.load(Ordering::Acquire) || self.generation.strong_count() == 0
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::Release);
    }
}

impl Consent {
    pub fn set_scope(&mut self, scope: Option<Scope>) {
        if self.generation.as_deref() != scope.as_ref() {
            self.generation = scope.map(Arc::new);
            self.granted = false;
        }
    }

    pub fn review(&self) -> Option<Review> {
        Some(Review(Arc::downgrade(self.generation.as_ref()?)))
    }

    pub fn grant(&mut self, review: Review, current: &Scope) -> bool {
        if !self.matches(&review.0, current) {
            return false;
        }
        self.generation = Some(Arc::new(current.clone()));
        self.granted = true;
        true
    }

    pub fn revoke(&mut self) {
        *self = Self::default();
    }

    pub fn lease(&self, current: &Scope) -> Option<Lease> {
        let generation = self.generation.as_ref()?;
        (self.granted && generation.as_ref() == current).then(|| Lease {
            generation: Arc::downgrade(generation),
            cancelled: AtomicBool::new(false),
        })
    }

    pub fn valid(&self, lease: &Lease, current: &Scope) -> bool {
        self.granted && !lease.is_cancelled() && self.matches(&lease.generation, current)
    }

    fn matches(&self, generation: &Weak<Scope>, current: &Scope) -> bool {
        self.generation.as_ref().is_some_and(|active| {
            active.as_ref() == current && generation.ptr_eq(&Arc::downgrade(active))
        })
    }
}

#[cfg(test)]
mod tests;
