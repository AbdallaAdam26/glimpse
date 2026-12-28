use super::{Action, Root, quick::Quick};
mod hit;
use hit::{Hit, Outcome};
use std::{
    io,
    time::{Duration, Instant},
};

pub(super) const QUERY_LIMIT: usize = 256;
const FILE_LIMIT: u64 = 512 * 1024;
const MAX_RESULTS: usize = 128;

#[derive(Clone, Copy, PartialEq)]
pub(super) enum Kind {
    Text,
    Symbols,
}

impl Kind {
    pub fn title(self) -> &'static str {
        match self {
            Self::Text => "Find in Files",
            Self::Symbols => "Workspace Symbols",
        }
    }

    fn file_limit(self) -> u64 {
        match self {
            Self::Text => FILE_LIMIT,
            Self::Symbols => crate::language::MAX_BYTES as u64,
        }
    }
}

pub(super) struct Results {
    kind: Kind,
    paths: Quick,
    hits: Vec<Hit>,
    _identities: Vec<std::fs::File>,
    pub partial: bool,
}

struct Budget {
    files: usize,
    bytes: u64,
    deadline: Instant,
}

impl Results {
    pub fn search(root: &Root, query: &str, kind: Kind) -> io::Result<Self> {
        let budget = Budget {
            files: if kind == Kind::Symbols { 512 } else { 1024 },
            bytes: if kind == Kind::Symbols { 8 } else { 16 } * 1024 * 1024,
            deadline: Instant::now() + Duration::from_secs(2),
        };
        Self::collect(root, query, kind, budget)
    }

    fn collect(root: &Root, query: &str, kind: Kind, mut budget: Budget) -> io::Result<Self> {
        if query.is_empty() {
            return Err(io::Error::other("Type a search term"));
        }
        if query.len() > QUERY_LIMIT {
            return Err(io::Error::other("Search limit is 256 UTF-8 bytes"));
        }
        let paths = Quick::scan(root)?;
        let mut partial = paths.partial;
        let mut hits = Vec::new();
        let mut identities = Vec::new();
        for file in 0..paths.len() {
            if kind == Kind::Symbols && !crate::language::supported(paths.path(file)) {
                continue;
            }
            if budget.files == 0 || Instant::now() >= budget.deadline {
                partial = true;
                break;
            }
            budget.files -= 1;
            let text = paths.read(root, file, |size| {
                if size > kind.file_limit() || size > budget.bytes {
                    return Err(io::Error::other("Search byte limit"));
                }
                budget.bytes -= size;
                Ok(())
            });
            let Ok((source, text)) = text else {
                partial = true;
                if budget.bytes == 0 {
                    break;
                }
                continue;
            };
            let before = hits.len();
            let outcome = kind.append(
                &mut hits,
                file,
                paths.path(file),
                &text,
                query,
                budget.deadline,
            );
            if hits.len() != before {
                identities.push(source._identity);
            }
            match outcome {
                Outcome::Complete => {}
                Outcome::Skipped => partial = true,
                Outcome::Limit => {
                    partial = true;
                    break;
                }
            }
        }
        root.verify()?;
        Ok(Self {
            kind,
            paths,
            hits,
            partial,
            _identities: identities,
        })
    }

    pub fn len(&self) -> usize {
        self.hits.len()
    }

    pub fn line(&self, index: usize, width: usize) -> String {
        let hit = &self.hits[index];
        hit.line(self.paths.path(hit.file), width)
    }

    pub fn open(&self, root: &Root, index: usize, query: &str) -> io::Result<Action> {
        let hit = &self.hits[index];
        let (mut source, text) = self.paths.read(root, hit.file, |size| {
            if size > self.kind.file_limit() {
                return Err(io::Error::other("File exceeds search limit"));
            }
            Ok(())
        })?;
        source.hit = Some(hit.verify(&text, query)?);
        Ok(Action::View(source, text))
    }
}

#[cfg(test)]
mod tests;
