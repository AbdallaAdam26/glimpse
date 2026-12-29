use super::super::{ImportPeek, candidate::script};
use super::{File, Importer, PEEK_LIMIT, Peek, denied, io, read_text};
use regex::Regex;
use std::sync::LazyLock;

fn forwarded<'a>(text: &'a str, name: &str) -> io::Result<&'a str> {
    static FORWARD: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r#"(?x-u)
            \A\s*export\s*\{\s*([A-Za-z_$][A-Za-z0-9_$]{0,127})\s*\}
            \s*from\s*("[./A-Za-z0-9_$-]+"|'[./A-Za-z0-9_$-]+')\s*;?\s*\z
        "#,
        )
        .unwrap()
    });
    let parts = FORWARD.captures(text).ok_or_else(denied)?;
    if &parts[1] != name || matches!(name, "default" | "type") {
        return Err(denied());
    }
    let quoted = parts.get(2).ok_or_else(denied)?.as_str();
    Ok(&quoted[1..quoted.len() - 1])
}

fn direct_candidate(text: &str, name: &str) -> bool {
    static HEADER: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"\A\s*export\s+(?:(?:async[ \t]+)?function|class|const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]{0,127})(?:[\s(<:={]|$)").unwrap()
    });
    static EXPORT: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\bexport\b").unwrap());
    HEADER.captures(text).is_some_and(|parts| &parts[1] == name)
        && EXPORT.find_iter(text).nth(1).is_none()
}

const VIA_LIMIT: u64 = 4096;

impl Importer<'_> {
    fn script_target(&self, specifier: &str, ancestors: &[&Self]) -> io::Result<Self> {
        let (source, identity) = self.target(specifier)?;
        if !script(&source)
            || identity == self.identity
            || ancestors.iter().any(|file| file.identity == identity)
        {
            return Err(denied());
        }
        Ok(Self {
            root: self.root,
            source,
            identity,
        })
    }

    fn recheck_statement(
        &self,
        specifier: &str,
        module: &Self,
        statement: &str,
        limit: u64,
    ) -> io::Result<()> {
        let current = self.recheck(specifier, &module.source, &module.identity)?;
        if read_text(current.as_file(), limit)? != statement {
            return Err(denied());
        }
        Ok(())
    }

    pub(super) fn reexport(
        &self,
        specifier: &str,
        name: &str,
        mut read: impl FnMut(&File, u64) -> io::Result<String>,
    ) -> io::Result<ImportPeek> {
        if !script(&self.source) || name.is_empty() || name.len() > 128 {
            return Err(denied());
        }
        let first = self.script_target(specifier, &[])?;
        let statement = read_text(first.identity.as_file(), PEEK_LIMIT)?;
        let next = forwarded(&statement, name)?;
        let second = first.script_target(next, &[self])?;
        let text = read(second.identity.as_file(), PEEK_LIMIT)?;
        if direct_candidate(&text, name) {
            self.recheck_statement(specifier, &first, &statement, PEEK_LIMIT)?;
            first.recheck(next, &second.source, &second.identity)?;
            return Ok(Peek {
                relative_path: second.source,
                text,
            }
            .into());
        }
        if text.len() as u64 > VIA_LIMIT {
            return Err(denied());
        }
        let last = forwarded(&text, name)?;
        let target = second.script_target(last, &[self, &first])?;
        let definition = read(target.identity.as_file(), PEEK_LIMIT)?;
        if !direct_candidate(&definition, name) {
            return Err(denied());
        }
        self.recheck_statement(specifier, &first, &statement, PEEK_LIMIT)?;
        first.recheck_statement(next, &second, &text, VIA_LIMIT)?;
        second.recheck(last, &target.source, &target.identity)?;
        Ok(ImportPeek {
            target: Peek {
                relative_path: target.source,
                text: definition,
            },
            via: Some(Peek {
                relative_path: second.source,
                text,
            }),
        })
    }
}
