use regex::Regex;
use std::sync::LazyLock;

static PRIVATE_KEY: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"-----BEGIN (?:(?:RSA|DSA|EC|OPENSSH|ENCRYPTED) )?PRIVATE KEY-----").unwrap()
});

static ASSIGNMENT: LazyLock<Regex> = LazyLock::new(|| {
    let key = r"(?:password|api[_-]?key|access[_-]?token)";
    Regex::new(&format!(
        r#"(?i)(?:^|[^\p{{ID_Continue}}$-])(?:{key}|"{key}"|'{key}')[ \t]*(?::[ \t]*(?:string|&?str)[ \t]*)?[:=][ \t]*["'\x60]"#
    )).unwrap()
});

pub(super) fn flagged(source: &str) -> bool {
    PRIVATE_KEY.is_match(source) || source.lines().any(has_literal)
}

fn has_literal(mut line: &str) -> bool {
    while let Some(found) = ASSIGNMENT.find(line) {
        let quote = line.as_bytes()[found.end() - 1];
        line = &line[found.end()..];
        let Some(end) = closing_quote(line, quote) else {
            return false;
        };
        let value = line[..end].trim();
        let reference = value.strip_prefix('$').is_some_and(|name| {
            !name.is_empty()
                && name
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'.'))
        });
        if !value.is_empty() && !reference && !value.contains("${") {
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
