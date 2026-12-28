use super::{Action, Root, quick::Quick};
use crate::display::{crop, escape};
use std::{
    io,
    time::{Duration, Instant},
};
use unicode_width::UnicodeWidthStr;

pub(super) const QUERY_LIMIT: usize = 256;
const FILE_LIMIT: u64 = 512 * 1024;
const MAX_RESULTS: usize = 128;

struct Hit {
    file: usize,
    row: usize,
    column: usize,
    prefix: String,
    excerpt: String,
}

pub(super) struct Results {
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
    pub fn search(root: &Root, query: &str) -> io::Result<Self> {
        let budget = Budget {
            files: 1024,
            bytes: 16 * 1024 * 1024,
            deadline: Instant::now() + Duration::from_secs(2),
        };
        Self::collect(root, query, budget)
    }

    fn collect(root: &Root, query: &str, mut budget: Budget) -> io::Result<Self> {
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
        'files: for file in 0..paths.len() {
            if file >= budget.files || Instant::now() >= budget.deadline {
                partial = true;
                break;
            }
            let text = paths.read(root, file, |size| {
                if size > FILE_LIMIT || size > budget.bytes {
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
            let mut identity = Some(source._identity);
            for (row, line) in text.lines().enumerate() {
                if row.is_multiple_of(256) && Instant::now() >= budget.deadline {
                    partial = true;
                    break 'files;
                }
                let Some(column) = line.find(query) else {
                    continue;
                };
                if hits.len() == MAX_RESULTS {
                    partial = true;
                    break 'files;
                }
                let start = line.ceil_char_boundary(column.saturating_sub(48));
                let end = line.floor_char_boundary((column + query.len() + 160).min(line.len()));
                if let Some(handle) = identity.take() {
                    identities.push(handle);
                }
                let prefix = escape(&line[start..column]).into_owned();
                let excerpt = escape(&line[column..end]).into_owned();
                hits.push(Hit {
                    file,
                    row,
                    column,
                    prefix,
                    excerpt,
                });
            }
        }
        root.verify()?;
        Ok(Self {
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
        let label = format!("{}:{}", self.paths.path(hit.file), hit.row + 1);
        let label_width = width.saturating_sub((width / 2).min(32));
        let left = escape(&label).width().saturating_sub(label_width);
        let label = crop(&label, left, label_width);
        let available = width.saturating_sub(label.width() + 2);
        let context = (available / 3).min(12);
        let prefix = crop(
            &hit.prefix,
            hit.prefix.width().saturating_sub(context),
            context,
        );
        format!("{label}  {prefix}{}", hit.excerpt)
    }

    pub fn open(&self, root: &Root, index: usize, query: &str) -> io::Result<Action> {
        let hit = &self.hits[index];
        let (mut source, text) = self.paths.read(root, hit.file, |size| {
            if size > FILE_LIMIT {
                return Err(io::Error::other("File exceeds search limit"));
            }
            Ok(())
        })?;
        if text.lines().nth(hit.row).and_then(|line| line.find(query)) != Some(hit.column) {
            return Err(io::Error::other("Match changed. Search again"));
        }
        source.hit = Some((hit.row, hit.column, query.to_owned()));
        Ok(Action::View(source, text))
    }
}

#[cfg(test)]
mod tests;
