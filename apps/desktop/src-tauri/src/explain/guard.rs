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
        r#"(?i)(?:^|[^\p{{ID_Continue}}$-])(?:{key}|"{key}"|'{key}')[ \t]*(?::[ \t]*(?:string|&?str)[ \t]*)?[:=][ \t\r\n]*["'\x60]"#
    )).unwrap()
});

static REFERENCE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^\$(?:[A-Za-z0-9_.]+|\{[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*\})$")
        .unwrap()
});

pub(super) fn flagged(source: &str) -> bool {
    PRIVATE_KEY.is_match(source) || has_literal(source)
}

fn has_literal(mut remaining: &str) -> bool {
    while let Some(found) = ASSIGNMENT.find(remaining) {
        let quote = remaining.as_bytes()[found.end() - 1];
        remaining = &remaining[found.end()..];
        if remaining.as_bytes().starts_with(&[quote, quote]) {
            return true;
        }
        let Some(end) = closing_quote(remaining, quote) else {
            return true;
        };
        let value = remaining[..end].trim_matches([' ', '\t', '\r', '\n']);
        if !value.is_empty() && !REFERENCE.is_match(value) {
            return true;
        }
        remaining = &remaining[end + 1..];
    }
    false
}

fn closing_quote(line: &str, quote: u8) -> Option<usize> {
    let mut bytes = line
        .bytes()
        .take_while(|b| !matches!(b, b'\r' | b'\n'))
        .enumerate();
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

#[cfg(test)]
mod tests {
    use super::flagged;

    #[test]
    fn literal_secrets_and_private_keys_are_flagged() {
        for source in [
            "const password = \"hunter2\"",
            "api_key: 'abc123'",
            "headers = { \"Authorization\": \"Bearer abc\" }",
            "access_token = `abc`",
            "password = \"\"\"abc\"\"\"",
            "password = \"unclosed",
            "-----BEGIN PRIVATE KEY-----",
            "-----BEGIN OPENSSH PRIVATE KEY-----",
        ] {
            assert!(flagged(source), "{source}");
        }
    }

    #[test]
    fn names_references_and_empty_values_are_not_secrets() {
        for source in [
            "if (!password) return false",
            "const password = process.env.PASSWORD",
            "password = \"\"",
            "api_key: \"${API_KEY}\"",
            "const passwordHint = \"Use ten characters\"",
        ] {
            assert!(!flagged(source), "{source}");
        }
    }
}
