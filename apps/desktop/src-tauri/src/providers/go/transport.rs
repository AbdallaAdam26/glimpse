mod http;
mod metadata;
pub use metadata::{fetch_catalog, fetch_usage};
#[cfg(test)]
mod tests;

use super::{SessionId, message::MAX_BYTES};
use crate::consent::Lease;
use std::sync::atomic::{AtomicBool, Ordering};

const ENDPOINT: &str = "https://opencode.ai/inference/go/anthropic/v1/messages";
const AGENT: &str = concat!("Glimpse/", env!("CARGO_PKG_VERSION"));

#[derive(Debug, PartialEq, Eq)]
pub enum TransportError {
    Cancelled,
    SessionChanged,
    InvalidHeader,
    InvalidRequest,
    Network,
    LimitReached,
    Status(u16),
    InvalidResponse,
    TooLarge,
}

struct Message<'a> {
    key: &'a str,
    conversation: &'a str,
    body: &'a str,
}

struct Guard<'a> {
    expected: &'a SessionId,
    current: &'a SessionId,
    cancelled: &'a AtomicBool,
    lease: &'a Lease,
}

impl Guard<'_> {
    fn check(&self) -> Result<(), TransportError> {
        if self.cancelled.load(Ordering::Acquire) || self.lease.is_cancelled() {
            return Err(TransportError::Cancelled);
        }
        if !self.expected.same_active_session(self.current) {
            return Err(TransportError::SessionChanged);
        }
        Ok(())
    }
}

type Reply = Result<(u16, Vec<u8>), TransportError>;

pub fn valid_key(key: &str) -> bool {
    (1..=4096).contains(&key.len())
        && key
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-._~+/=".contains(&b))
}

pub(crate) fn message_sender<'a>(
    expected: &SessionId,
    key: &'a str,
    conversation: &'a str,
) -> impl FnOnce(&SessionId, &str, &AtomicBool, &Lease) -> Reply + Send + 'a {
    sender(expected, key, conversation, http::post)
}

fn sender<'a>(
    expected: &SessionId,
    key: &'a str,
    conversation: &'a str,
    post: impl FnOnce(Message<'_>, &Guard<'_>) -> Reply + Send + 'a,
) -> impl FnOnce(&SessionId, &str, &AtomicBool, &Lease) -> Reply + Send + 'a {
    let expected = expected.clone();
    move |current, body, cancelled, lease| {
        let guard = Guard {
            expected: &expected,
            current,
            cancelled,
            lease,
        };
        guard.check()?;
        if !valid_key(key)
            || !(1..=128).contains(&conversation.len())
            || !conversation
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
        {
            return Err(TransportError::InvalidHeader);
        }
        if !super::request::is_prepared(body) {
            return Err(TransportError::InvalidRequest);
        }
        let result = post(
            Message {
                key,
                conversation,
                body,
            },
            &guard,
        );
        guard.check()?;
        result
    }
}
