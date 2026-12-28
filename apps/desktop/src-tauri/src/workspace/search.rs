use super::{PEEK_LIMIT, Root, scan};
use glimpse_core::read_text;
use serde::Serialize;
use std::{
    io,
    time::{Duration, Instant},
};

const MAX_HITS: usize = 200;
const MAX_BYTES: u64 = 16 * 1024 * 1024;
const PREVIEW_BYTES: usize = 256;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Hit {
    relative_path: String,
    line: usize,
    column: usize,
    preview: String,
}

#[derive(Default, Serialize)]
pub struct Results {
    matches: Vec<Hit>,
    truncated: bool,
    skipped: usize,
}

pub(super) fn run(
    root: &Root,
    query: &str,
    current: impl Fn() -> io::Result<()>,
) -> io::Result<Results> {
    if query.is_empty() || query.len() > 128 || query.contains(['\r', '\n', '\0']) {
        return Err(io::Error::other(
            "Enter a single line of text between 1 and 128 UTF-8 bytes.",
        ));
    }
    let deadline = Instant::now() + Duration::from_secs(2);
    let candidates = scan::candidates(root, &current)?;
    search(root, query, candidates, current, deadline, MAX_BYTES)
}

fn search(
    root: &Root,
    query: &str,
    candidates: scan::Files,
    current: impl Fn() -> io::Result<()>,
    deadline: Instant,
    mut remaining: u64,
) -> io::Result<Results> {
    let mut result = Results {
        truncated: candidates.truncated,
        skipped: candidates.skipped,
        ..Results::default()
    };
    for path in candidates.files {
        current()?;
        if Instant::now() >= deadline {
            result.truncated = true;
            break;
        }
        match read(root, &path, &mut remaining) {
            Err(_) => result.skipped += 1,
            Ok(None) => {
                result.truncated = true;
                break;
            }
            Ok(Some(text)) => {
                if !result.find(&path, &text, query, deadline) {
                    result.truncated = true;
                    break;
                }
            }
        }
    }
    root.verified_root()?;
    current()?;
    Ok(result)
}

fn read(root: &Root, path: &str, remaining: &mut u64) -> io::Result<Option<String>> {
    let (_, handle) = root.verified_file(path)?;
    let file = handle.as_file();
    let size = file.metadata()?.len();
    if size > PEEK_LIMIT {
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
    fn find(&mut self, path: &str, text: &str, query: &str, deadline: Instant) -> bool {
        let lines = text
            .split('\n')
            .flat_map(|part| part.strip_suffix('\r').unwrap_or(part).split('\r'));
        for (i, line) in lines.enumerate() {
            if i.is_multiple_of(256) && Instant::now() >= deadline {
                return false;
            }
            let Some(offset) = line.find(query) else {
                continue;
            };
            if self.matches.len() == MAX_HITS {
                return false;
            }
            let context = (PREVIEW_BYTES - query.len()) / 2;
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
            });
        }
        true
    }
}

#[cfg(test)]
mod tests;
