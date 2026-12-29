use regex::Regex;
use std::sync::LazyLock;

static PRIVATE_KEY: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"-----BEGIN (?:(?:RSA|DSA|EC|OPENSSH|ENCRYPTED) )?PRIVATE KEY-----").unwrap()
});

static ASSIGNMENT: LazyLock<Regex> = LazyLock::new(|| {
    let key = concat!(
        r"(?:password|api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret",
        r"|authorization|proxy-authorization|x-api-key)"
    );
    Regex::new(&format!(
        r#"(?i)(?:^|[^\p{{ID_Continue}}$-])(?:{key}|"{key}"|'{key}')[ \t]*(?::[ \t]*(?:string|&?str)[ \t]*)?[:=][ \t]*["'\x60]"#
    )).unwrap()
});

static REFERENCE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^\$(?:[A-Za-z0-9_.]+|\{[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*\})$")
        .unwrap()
});

pub(super) fn flagged(source: &str) -> bool {
    PRIVATE_KEY.is_match(source) || source.lines().any(has_literal)
}

fn has_literal(mut line: &str) -> bool {
    while let Some(found) = ASSIGNMENT.find(line) {
        let quote = line.as_bytes()[found.end() - 1];
        line = &line[found.end()..];
        let Some(end) = closing_quote(line, quote) else {
            return true;
        };
        let value = line[..end].trim();
        if !value.is_empty() && !REFERENCE.is_match(value) {
            return true;
        }
        line = &line[end + 1..];
    }
    false
}

fn closing_quote(line: &str, quote: u8) -> Option<usize> {
    let mut bytes = line.bytes().enumerate();
    while let Some((index, byte)) = bytes.next() {
        if byte == quote {
            return Some(index);
        }
        if byte == b'\\' {
            bytes.next();
        }
    }
    None
}
