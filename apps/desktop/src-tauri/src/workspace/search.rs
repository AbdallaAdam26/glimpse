mod matcher;

use super::{PEEK_LIMIT, Peek, Root, imports, scan};
use glimpse_core::read_text;
use matcher::Matcher;
use serde::Serialize;
use std::{
    io,
    time::{Duration, Instant},
};

const QUERY_BYTES: usize = 128;
const MAX_HITS: usize = 200;
pub(super) const MAX_BYTES: u64 = 16 * 1024 * 1024;
const PREVIEW_BYTES: usize = 256;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Hit {
    relative_path: String,
    line: usize,
    column: usize,
    preview: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    matched: Option<String>,
}

#[derive(Default, Serialize)]
pub struct Results {
    matches: Vec<Hit>,
    truncated: bool,
    skipped: usize,
}

#[derive(Default)]
pub(super) struct Options {
    pub ignore_case: bool,
    pub whole_word: bool,
    pub path_contains: String,
    pub caller_for: Option<String>,
}

pub(super) fn run(
    root: &Root,
    query: &str,
    options: Options,
    current: impl Fn() -> io::Result<()>,
) -> io::Result<Results> {
    let deadline = deadline_for(query)?;
    let include = path_filter(&options.path_contains)?;
    let caller = imports::caller_filter(options.caller_for.as_deref())?;
    let matcher = Matcher::new(query, &options)?;
    let candidates =
        scan::filtered_candidates(root, &current, |path| include(path) && caller(path))?;
    search(root, &matcher, candidates, current, deadline, MAX_BYTES)
}

pub(super) fn literal_regex(query: &str, ignore_case: bool) -> io::Result<regex::Regex> {
    regex::RegexBuilder::new(&regex::escape(query))
        .case_insensitive(ignore_case)
        .build()
        .map_err(io::Error::other)
}

pub(super) fn path_filter(value: &str) -> io::Result<impl Fn(&str) -> bool + '_> {
    if value.len() > QUERY_BYTES || value.contains(['\r', '\n', '\0']) {
        return Err(io::Error::other(
            "Enter a single-line path filter of at most 128 UTF-8 bytes.",
        ));
    }
    Ok(move |path: &str| path.contains(value))
}

pub(super) fn deadline_for(query: &str) -> io::Result<Instant> {
    if query.is_empty() || query.len() > QUERY_BYTES || query.contains(['\r', '\n', '\0']) {
        return Err(io::Error::other(
            "Enter a single line of text between 1 and 128 UTF-8 bytes.",
        ));
    }
    Ok(Instant::now() + Duration::from_secs(2))
}

fn search(
    root: &Root,
    matcher: &Matcher<'_>,
    candidates: scan::Files,
    current: impl Fn() -> io::Result<()>,
    deadline: Instant,
    remaining: u64,
) -> io::Result<Results> {
    let mut result = Results::default();
    let (truncated, skipped) = visit(
        root,
        candidates,
        current,
        deadline,
        remaining,
        PEEK_LIMIT,
        |file| result.find(&file.relative_path, &file.text, matcher, deadline),
    )?;
    result.truncated |= truncated;
    result.skipped = skipped;
    Ok(result)
}

pub(super) fn visit(
    root: &Root,
    candidates: scan::Files,
    current: impl Fn() -> io::Result<()>,
    deadline: Instant,
    mut remaining: u64,
    file_limit: u64,
    mut accept: impl FnMut(Peek) -> bool,
) -> io::Result<(bool, usize)> {
    let mut truncated = candidates.truncated;
    let mut skipped = candidates.skipped;
    for path in candidates.files {
        current()?;
        if Instant::now() >= deadline {
            truncated = true;
            break;
        }
        match read(root, &path, &mut remaining, file_limit) {
            Err(_) => skipped += 1,
            Ok(None) => {
                truncated = true;
                break;
            }
            Ok(Some(text)) => {
                if !accept(Peek {
                    relative_path: path,
                    text,
                }) {
                    truncated = true;
                    break;
                }
            }
        }
    }
    root.verified_root()?;
    current()?;
    Ok((truncated, skipped))
}

fn read(
    root: &Root,
    path: &str,
    remaining: &mut u64,
    file_limit: u64,
) -> io::Result<Option<String>> {
    let (_, handle) = root.verified_file(path)?;
    let file = handle.as_file();
    let size = file.metadata()?.len();
    if size > file_limit {
        return Err(io::Error::other("File too large for search."));
    }
    if size > *remaining {
        return Ok(None);
    }
    *remaining -= size;
    let text = read_text(file, size)?;
    if text.len() as u64 != size {
        return Err(io::Error::other("File changed during search."));
    }
    Ok(Some(text))
}

impl Results {
    fn find(&mut self, path: &str, text: &str, matcher: &Matcher<'_>, deadline: Instant) -> bool {
        let lines = text
            .split('\n')
            .flat_map(|part| part.strip_suffix('\r').unwrap_or(part).split('\r'));
        for (i, line) in lines.enumerate() {
            if i.is_multiple_of(256) && Instant::now() >= deadline {
                return false;
            }
            let range = match matcher.first(line, deadline) {
                Ok(Some(range)) => range,
                Ok(None) => continue,
                Err(()) => return false,
            };
            if range.len() > QUERY_BYTES {
                self.truncated = true;
                continue;
            }
            let offset = range.start;
            if self.matches.len() == MAX_HITS {
                return false;
            }
            let context = (PREVIEW_BYTES - range.len()) / 2;
            let start = line.ceil_char_boundary(
                offset
                    .saturating_sub(context)
                    .min(line.len().saturating_sub(PREVIEW_BYTES)),
            );
            let end = line.floor_char_boundary((start + PREVIEW_BYTES).min(line.len()));
            self.matches.push(Hit {
                relative_path: path.to_owned(),
                line: i + 1,
                column: line[..offset].encode_utf16().count() + 1,
                preview: line[start..end].to_owned(),
                matched: matches!(matcher, Matcher::Configured { .. })
                    .then(|| line[range].to_owned()),
            });
        }
        true
    }
}

#[cfg(test)]
mod tests;
