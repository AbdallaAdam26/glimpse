use super::{Root, ascii_identifier, denied, is_directory, policy};
use same_file::Handle;
use std::io::{self, Error};

pub(super) fn sibling(
    root: &Root,
    source: &str,
    source_identity: &Handle,
    specifier: &str,
) -> io::Result<(String, Handle)> {
    let name = specifier.strip_prefix('.').ok_or_else(denied)?;
    if name.len() > 4096 || !ascii_identifier(name) {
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
    if &target == source_identity {
        return Err(denied());
    }
    Ok((relative, target))
}
