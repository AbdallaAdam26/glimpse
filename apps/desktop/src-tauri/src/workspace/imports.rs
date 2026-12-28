mod lookup;
mod python;
mod rust;

use super::{
    PEEK_LIMIT, Workspace, denied, platform, policy,
    scope::{Directory, Root},
};
use crate::files::Session;
use std::io::{self, Error, ErrorKind};

const EXTENSIONS: [&str; 8] = ["js", "jsx", "mjs", "cjs", "ts", "tsx", "mts", "cts"];

fn ascii_identifier(name: &str) -> bool {
    let mut bytes = name.bytes();
    matches!(bytes.next(), Some(b'a'..=b'z' | b'A'..=b'Z' | b'_'))
        && bytes.all(|b| b.is_ascii_alphanumeric() || b == b'_')
}

pub(super) fn supported(path: &str) -> bool {
    path.rsplit_once('.')
        .is_some_and(|(_, ext)| EXTENSIONS.iter().any(|e| ext.eq_ignore_ascii_case(e)))
}

impl Workspace {
    pub(super) fn verify_import(
        &self,
        id: &str,
        path: &str,
        importer: &str,
        specifier: &str,
        session: &Session,
    ) -> bool {
        let Ok(root) = self.current(id) else {
            return false;
        };
        if path.ends_with(".py") || path.ends_with(".rs") {
            return verify_sibling(root, path, importer, specifier, session).unwrap_or(false);
        }
        let Ok(target) = active_module(root, path, session) else {
            return false;
        };
        if !supported(importer) || importer == target {
            return false;
        }
        let Ok((_, source)) = root.verified_file(importer) else {
            return false;
        };
        source
            .as_file()
            .metadata()
            .is_ok_and(|meta| meta.len() <= PEEK_LIMIT)
            && resolve(root, importer, specifier).is_ok_and(|resolved| resolved == target)
    }
}

fn verify_sibling(
    root: &Root,
    path: &str,
    importer: &str,
    specifier: &str,
    session: &Session,
) -> io::Result<bool> {
    let (target, active) = root.verified_active(path, session)?;
    let sibling = if target.ends_with(".rs") && rust::importer(importer) {
        if active.as_file().metadata()?.len() > PEEK_LIMIT {
            return Ok(false);
        }
        rust::sibling
    } else if target.ends_with(".py") && importer.ends_with(".py") {
        python::sibling
    } else {
        return Ok(false);
    };
    if importer.rsplit_once('/').map(|(dir, _)| dir) != target.rsplit_once('/').map(|(dir, _)| dir)
    {
        return Ok(false);
    }
    let (_, caller) = root.verified_file(importer)?;
    if caller == active || caller.as_file().metadata()?.len() > PEEK_LIMIT {
        return Ok(false);
    }
    let (relative, resolved) = sibling(root, importer, &caller, specifier)?;
    Ok(relative == target && resolved == active)
}

fn active_module(root: &Root, path: &str, session: &Session) -> io::Result<String> {
    let (relative, _) = root.verified_active(path, session)?;
    if !supported(&relative) {
        return Err(denied());
    }
    Ok(relative)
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
        find_candidate(&dir, name, &mut found)?;
        parts.push(name);
        is_directory(&dir, name)? == Some(true)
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
            return Err(Error::other(
                "Ambiguous import. Specify the exact module path.",
            ));
        }
        *found = Some(relative);
    }
    Ok(())
}
