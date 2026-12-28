mod reexport;

use super::{PEEK_LIMIT, Root, Session, Workspace, denied, python, resolve, rust, supported};
use crate::workspace::{ATTACHMENT_LIMIT, Peek};
use glimpse_core::read_text;
use same_file::Handle;
use std::{fs::File, io};

const MAX_IMPORTS: usize = 16;

enum Purpose {
    Preview,
    Attachment,
}

struct Importer<'a> {
    root: &'a Root,
    source: String,
    identity: Handle,
}

impl<'a> Importer<'a> {
    fn new(root: &'a Root, path: &str, session: &Session) -> io::Result<Self> {
        let (source, identity) = root.verified_active(path, session)?;
        if !source.ends_with(".py") && !supported(&source) && !rust::importer(&source) {
            return Err(denied());
        }
        Ok(Self {
            root,
            source,
            identity,
        })
    }

    fn target(&self, specifier: &str) -> io::Result<(String, Handle)> {
        if self.source.ends_with(".py") {
            python::sibling(self.root, &self.source, &self.identity, specifier)
        } else if rust::importer(&self.source) {
            rust::sibling(self.root, &self.source, &self.identity, specifier)
        } else {
            let relative = resolve(self.root, &self.source, specifier)?;
            let (_, target) = self.root.verified_file(&relative)?;
            Ok((relative, target))
        }
    }

    fn peek(&self, specifier: &str) -> io::Result<Peek> {
        self.read_with(specifier, Purpose::Preview, read_text)
    }

    fn read_with(
        &self,
        specifier: &str,
        purpose: Purpose,
        read: impl FnOnce(&File, u64) -> io::Result<String>,
    ) -> io::Result<Peek> {
        let (relative_path, target) = self.target(specifier)?;
        let limit = match purpose {
            Purpose::Preview => PEEK_LIMIT,
            Purpose::Attachment if relative_path == self.source || target == self.identity => {
                return Err(denied());
            }
            Purpose::Attachment => ATTACHMENT_LIMIT,
        };
        let text = read(target.as_file(), limit)?;
        self.recheck(specifier, &relative_path, &target)?;
        Ok(Peek {
            relative_path,
            text,
        })
    }

    fn recheck(&self, specifier: &str, relative_path: &str, target: &Handle) -> io::Result<Handle> {
        let (_, importer) = self.root.verified_file(&self.source)?;
        if importer != self.identity {
            return Err(denied());
        }
        let (resolved, current) = self.target(specifier)?;
        if resolved != relative_path || &current != target {
            return Err(denied());
        }
        Ok(current)
    }
}

impl Workspace {
    pub(in crate::workspace) fn peek_import(
        &self,
        id: &str,
        from_path: &str,
        specifier: &str,
        session: &Session,
    ) -> io::Result<Peek> {
        self.peek_import_target(id, from_path, specifier, None, session)
    }

    pub(in crate::workspace) fn peek_import_target(
        &self,
        id: &str,
        from_path: &str,
        specifier: &str,
        reexport: Option<&str>,
        session: &Session,
    ) -> io::Result<Peek> {
        let importer = Importer::new(self.current(id)?, from_path, session)?;
        match reexport {
            None => importer.peek(specifier),
            Some(name) if session.active_workspace() == Some((id, importer.source.as_str())) => {
                importer.reexport(specifier, name, read_text)
            }
            Some(_) => Err(denied()),
        }
    }

    pub(in crate::workspace) fn import_attachment(
        &self,
        id: &str,
        path: &str,
        specifier: &str,
        session: &Session,
    ) -> io::Result<Peek> {
        Importer::new(self.current(id)?, path, session)?.read_with(
            specifier,
            Purpose::Attachment,
            read_text,
        )
    }

    pub(in crate::workspace) fn resolve_imports(
        &self,
        id: &str,
        from_path: &str,
        specifiers: &[String],
        session: &Session,
    ) -> io::Result<Vec<Option<String>>> {
        if specifiers.len() > MAX_IMPORTS
            || specifiers.iter().enumerate().any(|(i, spec)| {
                spec.is_empty() || spec.len() > 4096 || specifiers[..i].contains(spec)
            })
        {
            return Err(io::Error::other(
                "Expected up to 16 distinct, nonempty module specifiers of at most 4096 bytes each.",
            ));
        }
        let root = self.current(id)?;
        let importer = Importer::new(root, from_path, session)?;
        let paths = specifiers
            .iter()
            .map(|specifier| importer.peek(specifier).ok().map(|peek| peek.relative_path))
            .collect();
        root.verified_active(from_path, session)?;
        Ok(paths)
    }
}

#[cfg(test)]
mod tests;
