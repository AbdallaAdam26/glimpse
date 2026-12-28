use super::{Root, ascii_identifier, denied, is_directory, policy};
use same_file::Handle;
use std::io::{self, Error};

const RESERVED: &[&str] = &[
    "_", "as", "async", "await", "break", "const", "continue", "crate", "dyn", "else", "enum",
    "extern", "false", "fn", "for", "if", "impl", "in", "let", "loop", "match", "mod", "move",
    "mut", "pub", "ref", "return", "self", "Self", "static", "struct", "super", "trait", "true",
    "type", "unsafe", "use", "where", "while", "abstract", "become", "box", "do", "final", "gen",
    "macro", "override", "priv", "try", "typeof", "unsized", "virtual", "yield",
];

pub(super) fn module_name(name: &str) -> bool {
    ascii_identifier(name) && !RESERVED.contains(&name) && policy::allowed(name)
}

pub(super) fn importer(source: &str) -> bool {
    matches!(
        source.rsplit('/').next(),
        Some("main.rs" | "lib.rs" | "mod.rs")
    )
}

pub(super) fn sibling(
    root: &Root,
    source: &str,
    active: &Handle,
    specifier: &str,
) -> io::Result<(String, Handle)> {
    let name = specifier.strip_prefix("self::").ok_or_else(denied)?;
    if specifier.len() > 4096 || !module_name(name) {
        return Err(denied());
    }
    let parent = source.rsplit_once('/').map_or("", |(dir, _)| dir);
    let mut dir = root.resolve(parent)?;
    let relative = format!("{}{name}.rs", dir.prefix);
    let (_, target) = root.verified_file(&relative)?;
    if &target == active {
        return Err(denied());
    }
    if is_directory(&dir, name)? == Some(true) {
        policy::validate(&format!("{}{name}/mod.rs", dir.prefix))?;
        dir.descend(name)?;
        if is_directory(&dir, "mod.rs")?.is_some() {
            return Err(Error::other(
                "Ambiguous Rust module. A sibling mod.rs also exists.",
            ));
        }
    }
    Ok((relative, target))
}
