use super::{Kind, MAX_RESULTS};
use crate::{
    display::{crop, escape},
    language,
};
use std::{io, rc::Rc, time::Instant};
use unicode_width::UnicodeWidthStr;

enum Detail {
    Text { prefix: String, excerpt: String },
    Symbol { name: String, snapshot: Rc<str> },
}

pub(super) struct Hit {
    pub file: usize,
    pub row: usize,
    column: usize,
    detail: Detail,
}

impl Hit {
    pub fn line(&self, path: &str, width: usize) -> String {
        let label = format!("{path}:{}", self.row + 1);
        let label_width = width.saturating_sub((width / 2).min(32));
        let left = escape(&label).width().saturating_sub(label_width);
        let label = crop(&label, left, label_width);
        match &self.detail {
            Detail::Symbol { name, .. } => format!("{label}  {name}"),
            Detail::Text { prefix, excerpt } => {
                let context = (width.saturating_sub(label.width() + 2) / 3).min(12);
                let prefix = crop(prefix, prefix.width().saturating_sub(context), context);
                format!("{label}  {prefix}{excerpt}")
            }
        }
    }

    pub fn verify(&self, text: &str, query: &str) -> io::Result<(usize, usize, String)> {
        let term = match &self.detail {
            Detail::Symbol { name, snapshot } => {
                if snapshot.as_ref() != text {
                    return Err(io::Error::other("Symbol file changed. Search again"));
                }
                name.clone()
            }
            Detail::Text { .. } => {
                if text.lines().nth(self.row).and_then(|line| line.find(query)) != Some(self.column)
                {
                    return Err(io::Error::other("Match changed. Search again"));
                }
                query.to_owned()
            }
        };
        Ok((self.row, self.column, term))
    }
}

pub(super) enum Outcome {
    Complete,
    Skipped,
    Limit,
}

impl Kind {
    pub(super) fn append(
        self,
        hits: &mut Vec<Hit>,
        file: usize,
        path: &str,
        text: &str,
        query: &str,
        deadline: Instant,
    ) -> Outcome {
        if self == Self::Symbols {
            if !text.contains(query) {
                return Outcome::Complete;
            }
            let Some(symbols) = language::workspace_symbols(path, text, deadline) else {
                return Outcome::Skipped;
            };
            let mut snapshot = None;
            for symbol in symbols {
                if !symbol.name.contains(query) {
                    continue;
                }
                if hits.len() == MAX_RESULTS || Instant::now() >= deadline {
                    return Outcome::Limit;
                }
                hits.push(Hit {
                    file,
                    row: symbol.name_position.row,
                    column: symbol.name_position.column,
                    detail: Detail::Symbol {
                        name: symbol.name.to_owned(),
                        snapshot: Rc::clone(snapshot.get_or_insert_with(|| Rc::from(text))),
                    },
                });
            }
        } else {
            for (row, line) in text.lines().enumerate() {
                if row.is_multiple_of(256) && Instant::now() >= deadline {
                    return Outcome::Limit;
                }
                let Some(column) = line.find(query) else {
                    continue;
                };
                if hits.len() == MAX_RESULTS {
                    return Outcome::Limit;
                }
                let start = line.ceil_char_boundary(column.saturating_sub(48));
                let end = line.floor_char_boundary((column + query.len() + 160).min(line.len()));
                hits.push(Hit {
                    file,
                    row,
                    column,
                    detail: Detail::Text {
                        prefix: escape(&line[start..column]).into_owned(),
                        excerpt: escape(&line[column..end]).into_owned(),
                    },
                });
            }
        }
        Outcome::Complete
    }
}
