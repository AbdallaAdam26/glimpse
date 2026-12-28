use super::super::candidate::script;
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

impl Importer<'_> {
    pub(super) fn reexport(
        &self,
        specifier: &str,
        name: &str,
        read: impl FnOnce(&File, u64) -> io::Result<String>,
    ) -> io::Result<Peek> {
        if !script(&self.source) || name.is_empty() || name.len() > 128 {
            return Err(denied());
        }
        let (source, identity) = self.target(specifier)?;
        if !script(&source) || identity == self.identity {
            return Err(denied());
        }
        let barrel = Importer {
            root: self.root,
            source,
            identity,
        };
        let statement = read_text(barrel.identity.as_file(), PEEK_LIMIT)?;
        let next = forwarded(&statement, name)?;
        let (relative_path, target) = barrel.target(next)?;
        if !script(&relative_path) || target == self.identity || target == barrel.identity {
            return Err(denied());
        }
        let text = read(target.as_file(), PEEK_LIMIT)?;
        if !direct_candidate(&text, name) {
            return Err(denied());
        }
        let current = self.recheck(specifier, &barrel.source, &barrel.identity)?;
        if read_text(current.as_file(), PEEK_LIMIT)? != statement {
            return Err(denied());
        }
        barrel.recheck(next, &relative_path, &target)?;
        Ok(Peek {
            relative_path,
            text,
        })
    }
}
