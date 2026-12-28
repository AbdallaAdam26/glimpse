mod calls;
mod deadline;
mod evidence;
mod highlight;
mod index;
mod insights;
use deadline::Deadline;
pub use highlight::{Span, Tone};

use std::{
    path::Path,
    time::{Duration, Instant},
};
use tree_sitter::{ParseOptions, Parser};

const MAX_DEPTH: usize = 96;
pub const MAX_PREVIEW_LINES: usize = 5;
pub const MAX_BYTES: usize = 256 * 1024;

#[derive(Debug)]
pub struct Symbol<'a> {
    body: std::ops::Range<usize>,
    pub name_position: tree_sitter::Point,
    pub name: &'a str,
    pub line: usize,
    pub end_line: usize,
    pub bytes: std::ops::Range<usize>,
    pub signature: String,
    pub evidence: evidence::Evidence,
    preview: Vec<usize>,
}

impl Symbol<'_> {
    pub fn preview(&self, limit: usize) -> impl Iterator<Item = usize> + '_ {
        let front = limit.saturating_sub(1).max(1);
        let last = self.preview.last().filter(|_| limit > 1);
        let mut previous = None;
        self.preview
            .iter()
            .take(front)
            .chain(last)
            .copied()
            .filter(move |&line| previous.replace(line) != Some(line))
    }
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
    tree: Option<tree_sitter::Tree>,
    pub symbols: Vec<Symbol<'a>>,
    pub links_unavailable: bool,
    pub calls: Vec<Call<'a>>,
}

#[derive(Default)]
pub struct Analysis<'a> {
    pub structure: Option<Structure<'a>>,
    pub spans: Vec<Span>,
}

pub fn analyze<'a>(path: &str, text: &'a str, color: bool) -> Option<Analysis<'a>> {
    analyze_with_clock(path, text, color, &Instant::now)
}

fn extension(path: &str) -> Option<String> {
    Some(Path::new(path).extension()?.to_str()?.to_ascii_lowercase())
}

pub fn supported(path: &str) -> bool {
    extension(path).is_some_and(|ext| grammar(&ext).is_some())
}

fn grammar(extension: &str) -> Option<tree_sitter::Language> {
    let language = match extension {
        "rs" => tree_sitter_rust::LANGUAGE,
        "py" | "pyi" => tree_sitter_python::LANGUAGE,
        "js" | "jsx" | "mjs" | "cjs" => tree_sitter_javascript::LANGUAGE,
        "ts" | "mts" | "cts" => tree_sitter_typescript::LANGUAGE_TYPESCRIPT,
        "tsx" => tree_sitter_typescript::LANGUAGE_TSX,
        _ => return None,
    };
    Some(language.into())
}

fn parse(extension: &str, text: &str, deadline: Deadline<'_>) -> Option<tree_sitter::Tree> {
    if text.len() > MAX_BYTES || deadline.expired() {
        return None;
    }
    let mut parser = Parser::new();
    parser.set_language(&grammar(extension)?).ok()?;
    let mut progress = |_: &tree_sitter::ParseState| deadline.progress();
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
    Some(tree)
}

pub fn workspace_symbols<'a>(path: &str, text: &'a str, end: Instant) -> Option<Vec<Symbol<'a>>> {
    let extension = extension(path)?;
    let remaining = end.saturating_duration_since(Instant::now());
    let deadline = Deadline::new(&Instant::now, remaining.min(Duration::from_millis(150)));
    let tree = parse(&extension, text, deadline)?;
    Some(index::build(tree.root_node(), text, deadline, extension == "pyi")?.symbols)
}

fn analyze_with_clock<'a>(
    path: &str,
    text: &'a str,
    color: bool,
    now: &dyn Fn() -> Instant,
) -> Option<Analysis<'a>> {
    let extension = extension(path)?;
    let deadline = Deadline::new(now, Duration::from_millis(150));
    let tree = parse(&extension, text, deadline)?;
    let root = tree.root_node();
    let mut structure = index::build(root, text, deadline, extension == "pyi")
        .filter(|index| !index.symbols.is_empty());
    let spans = if color && !deadline.expired() {
        highlight::query(root, &extension)
            .and_then(|query| highlight::collect(root, text, query, now))
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    if extension != "pyi"
        && let Some(index) = &mut structure
    {
        index.tree = Some(tree);
    }
    Some(Analysis { structure, spans })
}

#[cfg(test)]
mod tests;
