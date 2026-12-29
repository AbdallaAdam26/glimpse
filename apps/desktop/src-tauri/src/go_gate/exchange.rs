use super::{Current, Error, Pending, Selection, SessionId, go};
use crate::consent::Lease;
use std::sync::atomic::{AtomicBool, Ordering};

pub struct Client<'a> {
    session: &'a SessionId,
    key: &'a str,
    conversation: &'a str,
}

impl<'a> Client<'a> {
    pub fn new(session: &'a SessionId, key: &'a str, conversation: &'a str) -> Self {
        Self {
            session,
            key,
            conversation,
        }
    }
}

pub struct Dispatch<'a>(Pending<'a>);

pub struct Reply<'a> {
    pending: Pending<'a>,
    status: u16,
    bytes: Vec<u8>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum TransportFailure {
    Cancelled,
    Permission,
    Limit,
    Unavailable,
}

impl<'a> Pending<'a> {
    pub fn authorize(
        self,
        current: Current<'_>,
        selection: &Selection<'_>,
        now_ms: u64,
    ) -> Result<Dispatch<'a>, Error> {
        self.recheck(current, selection, now_ms)?;
        Ok(Dispatch(self))
    }
}

impl<'a> Dispatch<'a> {
    pub fn send(
        self,
        client: Client<'_>,
        cancelled: &AtomicBool,
    ) -> Result<Reply<'a>, TransportFailure> {
        let sender = go::message_sender(client.session, client.key, client.conversation);
        self.exchange(cancelled, sender)
    }

    pub fn send_with<E>(
        self,
        cancelled: &AtomicBool,
        sender: impl FnOnce(&SessionId, &str, &AtomicBool) -> Result<(u16, Vec<u8>), E>,
    ) -> Result<Reply<'a>, TransportFailure> {
        self.exchange(cancelled, |session, body, flag, _| {
            sender(session, body, flag).map_err(|_| go::TransportError::Network)
        })
    }

    pub(crate) fn exchange(
        self,
        cancelled: &AtomicBool,
        sender: impl FnOnce(
            &SessionId,
            &str,
            &AtomicBool,
            &Lease,
        ) -> Result<(u16, Vec<u8>), go::TransportError>,
    ) -> Result<Reply<'a>, TransportFailure> {
        let mut pending = self.0;
        if cancelled.load(Ordering::Acquire) || pending.lease.is_cancelled() {
            return Err(TransportFailure::Cancelled);
        }
        let result = sender(&pending.expected, &pending.body, cancelled, &pending.lease);
        if cancelled.load(Ordering::Acquire) || pending.lease.is_cancelled() {
            return Err(TransportFailure::Cancelled);
        }
        let (status, bytes) = match result {
            Err(go::TransportError::Status(401 | 403)) | Ok((401 | 403, _)) => {
                return Err(TransportFailure::Permission);
            }
            Err(go::TransportError::Status(429) | go::TransportError::LimitReached)
            | Ok((429, _)) => return Err(TransportFailure::Limit),
            Err(go::TransportError::Cancelled | go::TransportError::SessionChanged) => {
                return Err(TransportFailure::Cancelled);
            }
            Err(_) => return Err(TransportFailure::Unavailable),
            Ok(reply) => reply,
        };
        pending.body = String::new();
        Ok(Reply {
            pending,
            status,
            bytes,
        })
    }
}

impl Reply<'_> {
    pub fn accept(
        self,
        current: Current<'_>,
        selection: Selection<'_>,
        now_ms: u64,
    ) -> Result<String, Error> {
        self.pending
            .accept(current, selection, now_ms, self.status, &self.bytes)
    }
}
