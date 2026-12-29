mod candidate;
mod lookup;
mod python;
mod rust;
mod verify;

use super::{
    PEEK_LIMIT, Peek, Workspace, denied, platform, policy,
    scope::{Directory, Root},
};
use crate::files::Session;
pub(super) use candidate::caller_filter;
use std::io::{self, Error, ErrorKind};

const EXTENSIONS: [&str; 8] = ["js", "jsx", "mjs", "cjs", "ts", "tsx", "mts", "cts"];

#[derive(serde::Serialize)]
pub struct ImportPeek {
    #[serde(flatten)]
    target: Peek,
    #[serde(skip_serializing_if = "Option::is_none")]
    via: Option<Peek>,
}

impl From<Peek> for ImportPeek {
    fn from(target: Peek) -> Self {
        Self { target, via: None }
    }
}

fn ascii_identifier(name: &str) -> bool {
    let mut bytes = name.bytes();
    matches!(bytes.next(), Some(b'a'..=b'z' | b'A'..=b'Z' | b'_'))
        && bytes.all(|b| b.is_ascii_alphanumeric() || b == b'_')
}

pub(super) fn supported(path: &str) -> bool {
    path.rsplit_once('.')
        .is_some_and(|(_, ext)| EXTENSIONS.iter().any(|e| ext.eq_ignore_ascii_case(e)))
}

fn generated_directory_stem(name: &str) -> bool {
    matches!(
        name.to_ascii_lowercase().as_str(),
        "build"
            | "cache"
            | "coverage"
            | "dist"
            | "out"
            | "target"
            | "tmp"
            | "logs"
            | "deriveddata"
            | "__pycache__"
    )
}

fn resolve(root: &Root, source: &str, specifier: &str) -> io::Result<String> {
    if !(specifier.starts_with("./") || specifier.starts_with("../"))
        || specifier.len() > 4096
        || specifier.split('/').count() > 64
        || specifier.contains(['?', '#', '%', ':', '\\', '*', '{', '}', '`', '"', '\''])
    {
        return Err(denied());
    }
    let mut parts: Vec<_> = source.split('/').collect();
    parts.pop();
    let mut segments = specifier.split('/').peekable();
    let mut directory_only = false;
    while let Some(segment) = segments.next() {
        directory_only = matches!(segment, "" | "." | "..");
        match segment {
            "" if segments.peek().is_none() => (),
            "." => (),
            ".." => {
                if parts.is_empty() {
                    return Err(denied());
                }
                root.resolve(&parts.join("/"))?;
                parts.pop();
            }
            name if policy::allowed(name) => parts.push(name),
            name if segments.peek().is_none() && generated_directory_stem(name) => parts.push(name),
            _ => return Err(denied()),
        }
    }
    let mut found = None;
    let check_index = if directory_only {
        true
    } else {
        let name = parts.pop().ok_or_else(denied)?;
        if name.contains('.') {
            if !supported(name) {
                return Err(denied());
            }
            parts.push(name);
            return Ok(parts.join("/"));
        }
        let dir = root.resolve(&parts.join("/"))?;
        let directory = match is_directory(&dir, name)? {
            None => false,
            Some(true) if policy::allowed(name) => true,
            Some(_) => return Err(denied()),
        };
        find_candidate(&dir, name, &mut found)?;
        if directory && found.is_some() {
            return Err(ambiguous());
        }
        parts.push(name);
        directory
    };
    if check_index {
        let dir = root.resolve(&parts.join("/"))?;
        find_candidate(&dir, "index", &mut found)?;
    }
    found.ok_or_else(|| Error::other("No matching JavaScript or TypeScript module."))
}

fn is_directory(dir: &Directory, name: &str) -> io::Result<Option<bool>> {
    match platform::directory(dir.file(), &dir.path, name) {
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(None),
        result => result.map(Some),
    }
}

fn ambiguous() -> Error {
    Error::other("Ambiguous import. Specify the exact module path.")
}

fn find_candidate(dir: &Directory, stem: &str, found: &mut Option<String>) -> io::Result<()> {
    for ext in EXTENSIONS {
        let name = format!("{stem}.{ext}");
        let relative = format!("{}{name}", dir.prefix);
        policy::validate(&relative)?;
        if is_directory(dir, &name)? != Some(false) {
            continue;
        }
        if dir.rules.ignored(&relative, false) {
            return Err(denied());
        }
        if found.is_some() {
            return Err(ambiguous());
        }
        *found = Some(relative);
    }
    Ok(())
}
