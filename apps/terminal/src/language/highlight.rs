use std::{ops::ControlFlow, sync::OnceLock, time::Instant};
use tree_sitter::{Node, Query, QueryCursor, QueryCursorOptions, StreamingIterator};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tone {
    Keyword,
    Literal,
    Comment,
    Type,
}

#[derive(Debug)]
pub struct Span {
    pub start: usize,
    pub end: usize,
    pub tone: Tone,
}

fn query(root: Node, extension: &str) -> Option<&'static Query> {
    static JS: OnceLock<Option<Query>> = OnceLock::new();
    static TS: OnceLock<Option<Query>> = OnceLock::new();
    static TSX: OnceLock<Option<Query>> = OnceLock::new();
    static PY: OnceLock<Option<Query>> = OnceLock::new();
    let cache = match extension {
        "py" | "pyi" => &PY,
        "ts" | "mts" | "cts" => &TS,
        "tsx" => &TSX,
        _ => &JS,
    };
    cache
        .get_or_init(|| {
            let js = tree_sitter_javascript::HIGHLIGHT_QUERY;
            let source = match extension {
                "py" | "pyi" => tree_sitter_python::HIGHLIGHTS_QUERY.into(),
                "ts" | "mts" | "cts" | "tsx" => {
                    format!("{js}\n{}", tree_sitter_typescript::HIGHLIGHTS_QUERY)
                }
                _ => js.into(),
            };
            Query::new(&root.language(), &source).ok()
        })
        .as_ref()
}

pub(super) fn collect(root: Node, text: &str, extension: &str) -> Option<Vec<Span>> {
    let query = query(root, extension)?;
    let deadline = Instant::now() + std::time::Duration::from_millis(75);
    let mut cursor = QueryCursor::new();
    cursor.set_match_limit(256);
    let mut progress = |_: &tree_sitter::QueryCursorState| {
        if Instant::now() >= deadline {
            ControlFlow::Break(())
        } else {
            ControlFlow::Continue(())
        }
    };
    let options = QueryCursorOptions::new().progress_callback(&mut progress);
    let mut matches = cursor.matches_with_options(query, root, text.as_bytes(), options);
    let mut spans = Vec::new();
    let mut remaining = 16_384usize;
    while let Some(found) = matches.next() {
        if Instant::now() >= deadline {
            return None;
        }
        remaining = remaining.checked_sub(found.captures.len())?;
        for capture in found.captures {
            let tone = match query.capture_names()[capture.index as usize] {
                "keyword" => Tone::Keyword,
                "comment" => Tone::Comment,
                "string" | "number" | "constant.builtin" => Tone::Literal,
                "type.builtin" | "type" => Tone::Type,
                _ => continue,
            };
            spans.push(Span {
                start: capture.node.start_byte(),
                end: capture.node.end_byte(),
                tone,
            });
        }
    }
    drop(matches);
    if cursor.did_exceed_match_limit() || Instant::now() >= deadline {
        return None;
    }
    spans.sort_by_key(|s| (s.start, std::cmp::Reverse(s.end)));
    let mut end = 0;
    spans.retain(|s| {
        if s.start < end {
            return false;
        }
        end = s.end;
        true
    });
    Some(spans)
}
