use super::{PEEK_LIMIT, Peek, Root, denied, is_directory, policy};
use crate::files::Session;
use std::io::{self, Error};

pub(super) fn peek(
    root: &Root,
    from_path: &str,
    specifier: &str,
    session: &Session,
) -> io::Result<Peek> {
    let name = specifier.strip_prefix('.').ok_or_else(denied)?;
    let mut bytes = name.bytes();
    if name.len() > 4096
        || !matches!(bytes.next(), Some(b'a'..=b'z' | b'A'..=b'Z' | b'_'))
        || !bytes.all(|b| b.is_ascii_alphanumeric() || b == b'_')
    {
        return Err(denied());
    }
    let (source, active) = root.verified_active(from_path, session)?;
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
    if target == active {
        return Err(denied());
    }
    Peek::read(&relative, target, PEEK_LIMIT)
}
