use super::{AGENT, ENDPOINT, Guard, MAX_BYTES, Message, Reply, TransportError};
use reqwest::{
    blocking::{Client, Request},
    header::{ACCEPT, AUTHORIZATION, CONTENT_ENCODING, CONTENT_TYPE, HeaderValue, USER_AGENT},
    redirect, retry,
};
use std::{io::Read, time::Duration};

pub(super) fn client() -> Result<Client, TransportError> {
    Client::builder()
        .https_only(true)
        .http1_only()
        .no_proxy()
        .redirect(redirect::Policy::none())
        .retry(retry::never())
        .no_gzip()
        .no_brotli()
        .no_deflate()
        .no_zstd()
        .connect_timeout(Duration::from_secs(10))
        .build()
        .map_err(|_| TransportError::Network)
}

pub(super) fn authorization(key: &str) -> Result<HeaderValue, TransportError> {
    let mut authorization = HeaderValue::from_str(&format!("Bearer {key}"))
        .map_err(|_| TransportError::InvalidHeader)?;
    authorization.set_sensitive(true);
    Ok(authorization)
}

pub(super) fn request(client: &Client, message: Message<'_>) -> Result<Request, TransportError> {
    let mut session =
        HeaderValue::from_str(message.conversation).map_err(|_| TransportError::InvalidHeader)?;
    session.set_sensitive(true);
    client
        .post(ENDPOINT)
        .timeout(Duration::from_secs(60))
        .header(AUTHORIZATION, authorization(message.key)?)
        .header("x-opencode-session", session)
        .header(USER_AGENT, AGENT)
        .header(CONTENT_TYPE, "application/json")
        .header(ACCEPT, "application/json")
        .body(message.body.to_owned())
        .build()
        .map_err(|_| TransportError::InvalidHeader)
}

pub(super) fn post(message: Message<'_>, guard: &Guard<'_>) -> Reply {
    let client = client()?;
    let request = request(&client, message)?;
    execute(&client, request, MAX_BYTES, || guard.check())
}

pub(super) fn execute(
    client: &Client,
    request: Request,
    limit: usize,
    check: impl Fn() -> Result<(), TransportError>,
) -> Reply {
    let response = execute_checked(&check, || client.execute(request))?;
    check()?;
    let status = response.status().as_u16();
    if status == 200 && response.headers().contains_key(CONTENT_ENCODING) {
        return Err(TransportError::InvalidResponse);
    }
    read_bounded(status, response.content_length(), response, limit, check)
}

pub(super) fn execute_checked<T, E>(
    check: impl FnOnce() -> Result<(), TransportError>,
    execute: impl FnOnce() -> Result<T, E>,
) -> Result<T, TransportError> {
    check()?;
    execute().map_err(|_| TransportError::Network)
}

#[cfg(test)]
pub(super) fn read_response(
    status: u16,
    length: Option<u64>,
    body: impl Read,
    guard: &Guard<'_>,
) -> Reply {
    read_bounded(status, length, body, MAX_BYTES, || guard.check())
}

pub(super) fn read_bounded(
    status: u16,
    length: Option<u64>,
    mut body: impl Read,
    max: usize,
    check: impl Fn() -> Result<(), TransportError>,
) -> Reply {
    if status != 200 {
        return Err(TransportError::Status(status));
    }
    if length.is_some_and(|n| n > max as u64) {
        return Err(TransportError::TooLarge);
    }
    let mut bytes = Vec::new();
    let mut chunk = [0; 8192];
    loop {
        check()?;
        let limit = chunk.len().min(max + 1 - bytes.len());
        let n = body
            .read(&mut chunk[..limit])
            .map_err(|_| TransportError::Network)?;
        if n == 0 {
            break;
        }
        if bytes.len() + n > max {
            return Err(TransportError::TooLarge);
        }
        bytes.extend_from_slice(&chunk[..n]);
    }
    if bytes.is_empty() || length.is_some_and(|n| n != bytes.len() as u64) {
        return Err(TransportError::InvalidResponse);
    }
    check()?;
    Ok((200, bytes))
}
