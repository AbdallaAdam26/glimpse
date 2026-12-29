use super::{Peek, Root, imports, scan, search};
use serde::Serialize;
use std::io;

const FILE_LIMIT: u64 = 250_000;
const MAX_FILES: usize = 24;
const MAX_TEXT: usize = 2 * 1024 * 1024;

#[derive(Serialize)]
pub struct Candidates {
    files: Vec<Peek>,
    truncated: bool,
    skipped: usize,
}

fn supported(name: &str) -> bool {
    imports::supported(name)
        || name.rsplit_once('.').is_some_and(|(_, ext)| {
            ["py", "pyi", "rs"]
                .iter()
                .any(|suffix| ext.eq_ignore_ascii_case(suffix))
        })
}

pub(super) fn run(
    root: &Root,
    query: &str,
    path_contains: &str,
    ignore_case: bool,
    current: impl Fn() -> io::Result<()>,
) -> io::Result<Candidates> {
    let deadline = search::deadline_for(query)?;
    let include = search::path_filter(path_contains)?;
    let folded = ignore_case
        .then(|| search::literal_regex(query, true))
        .transpose()?;
    let paths = scan::filtered_candidates(root, &current, |path| supported(path) && include(path))?;
    let mut files = Vec::new();
    let mut remaining = MAX_TEXT;
    let (truncated, skipped) = search::visit(
        root,
        paths,
        current,
        deadline,
        search::MAX_BYTES,
        FILE_LIMIT,
        |file| {
            let matches = match &folded {
                Some(pattern) => pattern.is_match(&file.text),
                None => file.text.contains(query),
            };
            if !matches {
                return true;
            }
            if files.len() == MAX_FILES || file.text.len() > remaining {
                return false;
            }
            remaining -= file.text.len();
            files.push(file);
            true
        },
    )?;
    Ok(Candidates {
        files,
        truncated,
        skipped,
    })
}

#[cfg(test)]
mod tests;
