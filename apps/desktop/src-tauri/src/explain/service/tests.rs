use super::*;
use crate::explain::prompt::sample;
use std::{
    io::{Read, Write},
    net::TcpListener,
    thread::{self, JoinHandle},
};

fn custom(url: &str) -> Result<Service, &'static str> {
    Service::new(Provider::Custom, url, "test-model")
}

#[test]
fn only_secure_or_local_addresses_are_accepted() {
    assert_eq!(
        custom("https://api.example.com/v1/").unwrap().url(),
        "https://api.example.com/v1/chat/completions"
    );
    for url in [
        "http://localhost:11434/v1",
        "http://127.0.0.1:8080",
        "http://[::1]:9/v1",
    ] {
        assert!(custom(url).is_ok(), "{url}");
    }
    for url in [
        "http://api.example.com/v1",
        "http://localhost.example.com",
        "ftp://localhost",
        "file:///etc/hosts",
        "https://user:pass@example.com",
        "https://example.com?key=1",
        "example.com",
        "",
    ] {
        assert!(custom(url).is_err(), "{url}");
    }
    assert!(Service::new(Provider::Custom, "https://example.com", " ").is_err());
}

#[test]
fn the_built_in_service_ignores_a_custom_address() {
    let service = Service::new(Provider::Go, "https://example.com", "other").unwrap();
    assert_eq!(service.url(), GO_URL);
    assert_eq!(service.model, GO_MODEL);
}

/// Answers one request and hands back what was received.
fn server(status: &'static str, body: String) -> (String, JoinHandle<String>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/v1", listener.local_addr().unwrap());
    let handle = thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut received = Vec::new();
        let mut buffer = [0; 4096];
        loop {
            let read = stream.read(&mut buffer).unwrap();
            received.extend_from_slice(&buffer[..read]);
            let text = String::from_utf8_lossy(&received).into_owned();
            let Some((head, rest)) = text.split_once("\r\n\r\n") else {
                continue;
            };
            let length: usize = head
                .lines()
                .find_map(|line| {
                    line.to_ascii_lowercase()
                        .strip_prefix("content-length: ")?
                        .parse()
                        .ok()
                })
                .unwrap();
            if rest.len() >= length || read == 0 {
                write!(
                    stream,
                    "HTTP/1.1 {status}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
                return text;
            }
        }
    });
    (url, handle)
}

fn ask(url: &str, key: &str) -> Result<Explanation, String> {
    let service = custom(url).unwrap();
    tauri::async_runtime::block_on(service.explain(key, "session", &sample("run()", false)))
}

#[test]
fn a_chat_reply_becomes_an_explanation() {
    let reply = json!({"choices": [{"message": {"content": "{\"summary\": \"Runs it.\"}"}}]});
    let (url, handle) = server("200 OK", reply.to_string());
    let value = serde_json::to_value(ask(&url, "secret").unwrap()).unwrap();
    assert_eq!(value["summary"], "Runs it.");
    let sent = handle.join().unwrap();
    assert!(sent.starts_with("POST /v1/chat/completions "));
    assert!(
        sent.to_ascii_lowercase()
            .contains("authorization: bearer secret")
    );
    assert!(sent.contains("10| run()"));
}

#[test]
fn a_local_model_needs_no_key() {
    let (url, handle) = server("401 Unauthorized", String::new());
    assert!(ask(&url, "").unwrap_err().contains("key"));
    assert!(
        !handle
            .join()
            .unwrap()
            .to_ascii_lowercase()
            .contains("authorization")
    );
}

#[test]
fn failures_are_described_without_repeating_the_response() {
    let (url, handle) = server("500 Internal Server Error", "private detail".into());
    let error = ask(&url, "k").unwrap_err();
    assert!(error.contains("500") && !error.contains("private"));
    handle.join().unwrap();
    let (url, handle) = server("200 OK", "not json".into());
    assert_eq!(ask(&url, "k").unwrap_err(), UNREADABLE);
    handle.join().unwrap();
}

#[test]
fn the_built_in_service_reads_text_after_thinking() {
    let service = Service::new(Provider::Go, "", "").unwrap();
    let reply = json!({"content": [{"type": "thinking", "thinking": "hm"}, {"type": "text", "text": "{}"}]});
    assert_eq!(service.text(&reply).as_deref(), Some("{}"));
    assert_eq!(service.text(&json!({"content": []})), None);
}
