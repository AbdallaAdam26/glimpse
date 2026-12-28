use super::{
    Peek, Workspace, denied, platform, policy,
    scope::{Directory, Root},
};
use crate::files::Session;
use std::{
    io::{self, Error, ErrorKind},
    path::Path,
};

const EXTENSIONS: [&str; 8] = ["js", "jsx", "mjs", "cjs", "ts", "tsx", "mts", "cts"];

fn supported(path: &str) -> bool {
    path.rsplit_once('.')
        .is_some_and(|(_, ext)| EXTENSIONS.iter().any(|e| ext.eq_ignore_ascii_case(e)))
}

impl Workspace {
    pub(super) fn peek_import(
        &self,
        id: &str,
        from_path: &str,
        specifier: &str,
        session: &Session,
    ) -> io::Result<Peek> {
        let root = self.current(id)?;
        let active = session.active_identity(from_path)?;
        let source = root.relative(Path::new(from_path))?;
        if !supported(&source) {
            return Err(denied());
        }
        self.with_verified_file(id, &source, |_, identity| {
            if &identity != active {
                return Err(denied());
            }
            Ok(())
        })?;
        let target = resolve(root, &source, specifier)?;
        self.peek(id, &target)
    }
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
