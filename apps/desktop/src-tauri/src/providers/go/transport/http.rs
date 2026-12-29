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
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|_| TransportError::Network)
}

pub(super) fn request(client: &Client, message: Message<'_>) -> Result<Request, TransportError> {
    let mut authorization = HeaderValue::from_str(&format!("Bearer {}", message.key))
        .map_err(|_| TransportError::InvalidHeader)?;
    authorization.set_sensitive(true);
    let mut session =
        HeaderValue::from_str(message.conversation).map_err(|_| TransportError::InvalidHeader)?;
    session.set_sensitive(true);
    client
        .post(ENDPOINT)
        .header(AUTHORIZATION, authorization)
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
    let response = execute_checked(guard, || client.execute(request))?;
    guard.check()?;
    if response.headers().contains_key(CONTENT_ENCODING) {
        return Err(TransportError::InvalidResponse);
    }
    read_response(
        response.status().as_u16(),
        response.content_length(),
        response,
        guard,
    )
}

pub(super) fn execute_checked<T, E>(
    guard: &Guard<'_>,
    execute: impl FnOnce() -> Result<T, E>,
) -> Result<T, TransportError> {
    guard.check()?;
    execute().map_err(|_| TransportError::Network)
}

pub(super) fn read_response(
    status: u16,
    length: Option<u64>,
    mut body: impl Read,
    guard: &Guard<'_>,
) -> Reply {
    if status != 200 {
        return Err(TransportError::Status(status));
    }
    if length.is_some_and(|n| n > MAX_BYTES as u64) {
        return Err(TransportError::TooLarge);
    }
    let mut bytes = Vec::new();
    let mut chunk = [0; 8192];
    loop {
        guard.check()?;
        let limit = chunk.len().min(MAX_BYTES + 1 - bytes.len());
        let n = body
            .read(&mut chunk[..limit])
            .map_err(|_| TransportError::Network)?;
        if n == 0 {
            break;
        }
        if bytes.len() + n > MAX_BYTES {
            return Err(TransportError::TooLarge);
        }
        bytes.extend_from_slice(&chunk[..n]);
    }
    if bytes.is_empty() || length.is_some_and(|n| n != bytes.len() as u64) {
        return Err(TransportError::InvalidResponse);
    }
    Ok((status, bytes))
}
