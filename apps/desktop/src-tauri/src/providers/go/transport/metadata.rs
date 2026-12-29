use super::{AGENT, Reply, TransportError, http, valid_key};
use crate::providers::go::{Block, BoundCatalog, BoundUsage, SessionId, catalog, usage};
use reqwest::{
    blocking::{Client, Request},
    header::{ACCEPT, AUTHORIZATION, USER_AGENT},
};
use std::{
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

#[cfg(test)]
mod tests;

enum Endpoint {
    Catalog,
    Usage,
}

impl Endpoint {
    fn route(self) -> (&'static str, usize) {
        match self {
            Self::Catalog => (
                "https://opencode.ai/inference/go/v1/models",
                catalog::MAX_BYTES,
            ),
            Self::Usage => (
                "https://opencode.ai/inference/go/v1/usage",
                usage::MAX_BODY_BYTES,
            ),
        }
    }
}

type Check<'a> = &'a dyn Fn() -> Result<(), TransportError>;

fn fetch<T>(
    endpoint: Endpoint,
    session: &SessionId,
    key: &str,
    cancelled: &AtomicBool,
    execute: impl FnOnce(&Client, Request, usize, Check<'_>) -> Reply,
    parse: impl FnOnce(&SessionId, &[u8], u64) -> Result<T, TransportError>,
) -> Result<T, TransportError> {
    let check = || {
        if cancelled.load(Ordering::Acquire) {
            return Err(TransportError::Cancelled);
        }
        if !session.is_active() {
            return Err(TransportError::SessionChanged);
        }
        Ok(())
    };
    check()?;
    if !valid_key(key) {
        return Err(TransportError::InvalidHeader);
    }
    let (url, limit) = endpoint.route();
    let client = http::client()?;
    let request = client
        .get(url)
        .timeout(Duration::from_secs(15))
        .header(AUTHORIZATION, http::authorization(key)?)
        .header(USER_AGENT, AGENT)
        .header(ACCEPT, "application/json")
        .build()
        .map_err(|_| TransportError::InvalidRequest)?;
    let observed = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| TransportError::InvalidRequest)?
        .as_millis() as u64;
    let result = execute(&client, request, limit, &check);
    check()?;
    let (status, bytes) = result?;
    if status != 200 {
        return Err(TransportError::Status(status));
    }
    let parsed = parse(session, &bytes, observed);
    check()?;
    parsed
}

fn catalog_response(
    session: &SessionId,
    bytes: &[u8],
    observed: u64,
) -> Result<BoundCatalog, TransportError> {
    session
        .parse_catalog(200, bytes, observed)
        .ok_or(TransportError::InvalidResponse)
}

fn usage_response(
    session: &SessionId,
    bytes: &[u8],
    observed: u64,
) -> Result<BoundUsage, TransportError> {
    session
        .parse_usage(200, bytes, observed)
        .map_err(|error| match error {
            Block::LimitReached => TransportError::LimitReached,
            _ => TransportError::InvalidResponse,
        })
}

pub fn fetch_catalog(
    session: &SessionId,
    key: &str,
    cancelled: &AtomicBool,
) -> Result<BoundCatalog, TransportError> {
    fetch(
        Endpoint::Catalog,
        session,
        key,
        cancelled,
        |c, r, l, check| http::execute(c, r, l, check),
        catalog_response,
    )
}

pub fn fetch_usage(
    session: &SessionId,
    key: &str,
    cancelled: &AtomicBool,
) -> Result<BoundUsage, TransportError> {
    fetch(
        Endpoint::Usage,
        session,
        key,
        cancelled,
        |c, r, l, check| http::execute(c, r, l, check),
        usage_response,
    )
}
