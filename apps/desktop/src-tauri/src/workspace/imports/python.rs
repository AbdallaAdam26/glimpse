use super::{PEEK_LIMIT, Peek, Root, denied, is_directory, policy};
use crate::files::Session;
use same_file::Handle;
use std::io::{self, Error};

pub(super) fn peek(
    root: &Root,
    from_path: &str,
    specifier: &str,
    session: &Session,
) -> io::Result<Peek> {
    let (source, active) = root.verified_active(from_path, session)?;
    let (relative, target) = sibling(root, &source, active, specifier)?;
    Peek::read(&relative, target, PEEK_LIMIT)
}

pub(super) fn verify(
    root: &Root,
    path: &str,
    importer: &str,
    specifier: &str,
    session: &Session,
) -> io::Result<bool> {
    if !importer.ends_with(".py") {
        return Ok(false);
    }
    let (target, active) = root.verified_active(path, session)?;
    let (_, caller) = root.verified_file(importer)?;
    if caller == active || caller.as_file().metadata()?.len() > PEEK_LIMIT {
        return Ok(false);
    }
    let (relative, resolved) = sibling(root, importer, caller, specifier)?;
    Ok(relative == target && resolved == active)
}

fn sibling(
    root: &Root,
    source: &str,
    source_identity: Handle,
    specifier: &str,
) -> io::Result<(String, Handle)> {
    let name = specifier.strip_prefix('.').ok_or_else(denied)?;
    let mut bytes = name.bytes();
    if name.len() > 4096
        || !matches!(bytes.next(), Some(b'a'..=b'z' | b'A'..=b'Z' | b'_'))
        || !bytes.all(|b| b.is_ascii_alphanumeric() || b == b'_')
    {
        return Err(denied());
    }
    let parent = source.rsplit_once('/').map_or("", |(dir, _)| dir);
    let dir = root.resolve(parent)?;
    let relative = format!("{}{name}.py", dir.prefix);
    policy::validate(&relative)?;
    if is_directory(&dir, name)? == Some(true) {
        return Err(Error::other(
            "Ambiguous Python import. A sibling directory has the same name.",
        ));
    }
    let (_, target) = root.verified_file(&relative)?;
    if target == source_identity {
        return Err(denied());
    }
    Ok((relative, target))
}
