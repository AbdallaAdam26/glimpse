mod calls;
mod highlight;
mod index;
pub use highlight::{Span, Tone};

use std::{
    ops::ControlFlow,
    path::Path,
    time::{Duration, Instant},
};
use tree_sitter::{ParseOptions, Parser};

const MAX_BYTES: usize = 256 * 1024;

#[derive(Debug)]
pub struct Symbol<'a> {
    pub name: &'a str,
    pub line: usize,
    pub end_line: usize,
    pub signature: String,
    pub preview: Vec<usize>,
}

#[derive(Clone, Copy, Debug)]
pub struct Call<'a> {
    pub name: &'a str,
    pub caller: Option<usize>,
    pub line: usize,
    pub column: usize,
    pub target: Option<usize>,
}

#[derive(Debug, Default)]
pub struct Structure<'a> {
    pub symbols: Vec<Symbol<'a>>,
    pub calls: Vec<Call<'a>>,
}

#[derive(Default)]
pub struct Analysis<'a> {
    pub structure: Option<Structure<'a>>,
    pub spans: Vec<Span>,
}

pub fn analyze<'a>(path: &str, text: &'a str, color: bool) -> Option<Analysis<'a>> {
    let deadline = Instant::now() + Duration::from_millis(150);
    if text.len() > MAX_BYTES {
        return None;
    }
    let extension = Path::new(path).extension()?.to_str()?.to_ascii_lowercase();
    let language = match extension.as_str() {
        "py" | "pyi" => tree_sitter_python::LANGUAGE,
        "js" | "jsx" | "mjs" | "cjs" => tree_sitter_javascript::LANGUAGE,
        "ts" | "mts" | "cts" => tree_sitter_typescript::LANGUAGE_TYPESCRIPT,
        "tsx" => tree_sitter_typescript::LANGUAGE_TSX,
        _ => return None,
    };
    let mut parser = Parser::new();
    parser.set_language(&language.into()).ok()?;
    let mut progress = |_: &tree_sitter::ParseState| {
        if Instant::now() >= deadline {
            ControlFlow::Break(())
        } else {
            ControlFlow::Continue(())
        }
    };
    let options = ParseOptions::new().progress_callback(&mut progress);
    let tree = parser.parse_with_options(
        &mut |offset, _| &text.as_bytes()[offset..],
        None,
        Some(options),
    )?;
    let root = tree.root_node();
    if root.has_error() || root.descendant_count() > 65_536 {
        return None;
    }
    let structure = index::build(root, text, deadline, extension == "pyi");
    let spans = if color && Instant::now() < deadline {
        highlight::collect(root, text, &extension).unwrap_or_default()
    } else {
        Vec::new()
    };
    Some(Analysis { structure, spans })
}

#[cfg(test)]
mod tests;
