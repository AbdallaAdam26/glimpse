const SKIP: &[&str] = &[
    "node_modules",
    "bower_components",
    "vendor",
    "vendors",
    "thirdparty",
    "third-party",
    "third_party",
    "deps",
    "pods",
    "dist",
    "build",
    "out",
    "target",
    "coverage",
    "generated",
    "__generated__",
    "gen",
    "cache",
    "tmp",
    "venv",
    "env",
    "__pycache__",
    "example",
    "examples",
    "sample",
    "samples",
    "fixture",
    "fixtures",
    "__fixtures__",
    "mock",
    "mocks",
    "__mocks__",
    "doc",
    "docs",
    "benchmark",
    "benchmarks",
];
const ENTRY: &[&str] = &["main", "__main__", "index", "cli", "app"];
const FEATURE: &[&str] = &[
    "middleware",
    "router",
    "routes",
    "handler",
    "handlers",
    "auth",
    "session",
];
const README: &[&str] = &[
    "readme.md",
    "readme.txt",
    "readme",
    "readme.markdown",
    "readme.rst",
];

fn hint(path: &str) -> Option<(usize, usize, String)> {
    if path.len() > 512
        || path.contains(['\\', ':', '<', '>'])
        || path.chars().any(|c| {
            c.is_control()
                || matches!(c,
                    '\u{061c}' | '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}'
                    | '\u{2060}'..='\u{206f}' | '\u{feff}'
                )
        })
    {
        return None;
    }
    let path = path.to_ascii_lowercase();
    let mut parts: Vec<_> = path.split('/').collect();
    if parts.iter().any(|part| {
        part.is_empty() || part.trim() != *part || part.starts_with('.') || part.ends_with('.')
    }) {
        return None;
    }
    let file = parts.pop()?;
    if parts.is_empty()
        && let Some(rank) = README.iter().position(|&n| n == file)
    {
        return Some((0, rank, "Root README".into()));
    }
    let (stem, extension) = file.rsplit_once('.')?;
    if !matches!(
        extension,
        "js" | "ts"
            | "cjs"
            | "cts"
            | "mjs"
            | "mts"
            | "jsx"
            | "tsx"
            | "py"
            | "go"
            | "rs"
            | "rb"
            | "java"
            | "kt"
            | "swift"
            | "cs"
            | "c"
            | "cpp"
            | "php"
    ) || parts.iter().any(|part| SKIP.contains(part))
    {
        return None;
    }
    let mut test = false;
    for word in stem.split(['.', '_', '-']) {
        match word {
            "min" | "generated" | "gen" | "bundle" | "vendor" | "d" => return None,
            "test" | "tests" | "spec" => test = true,
            _ => {}
        }
    }
    let depth = parts.len();
    if test {
        return Some((2, 1000 + depth, "Test filename".into()));
    }
    if parts
        .iter()
        .any(|part| matches!(*part, "tests" | "test" | "__tests__" | "specs" | "spec"))
    {
        return None;
    }
    if let Some(rank) = ENTRY.iter().position(|&name| name == stem) {
        return Some((1, 10 * depth + rank, "Possible entry point".into()));
    }
    let rank = FEATURE.iter().position(|&name| name == stem)?;
    Some((2, 100 * rank + depth, format!("Named {stem}")))
}

pub(super) struct Pick {
    pub file: usize,
    pub reason: String,
    pub intro: bool,
    rank: usize,
}

pub(super) fn select<'a>(paths: impl Iterator<Item = &'a str>) -> impl Iterator<Item = Pick> {
    let mut best: [Option<Pick>; 3] = [None, None, None];
    for (file, path) in paths.enumerate() {
        if let Some((slot, rank, reason)) = hint(path)
            && best[slot].as_ref().is_none_or(|prior| rank < prior.rank)
        {
            best[slot] = Some(Pick {
                file,
                reason,
                rank,
                intro: slot == 0 && rank < 3,
            });
        }
    }
    best.into_iter().flatten()
}
