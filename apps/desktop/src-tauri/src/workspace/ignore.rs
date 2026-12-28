use super::platform;
use regex::{RegexSet, RegexSetBuilder};
use std::{
    fs::File,
    io::{self, Error, ErrorKind},
    path::Path,
    sync::Arc,
};

const MAX_BYTES: u64 = 64 * 1024;

#[derive(Clone, Default)]
pub(super) struct Rules {
    exclusions: Option<Arc<Group>>,
    groups: Vec<Arc<Group>>,
    bytes: u64,
}

struct Group {
    patterns: RegexSet,
    rules: Vec<Rule>,
    prefix_len: usize,
}

struct Rule {
    exclude: bool,
    directory_only: bool,
}

fn invalid() -> Error {
    Error::other("Cannot safely apply workspace .gitignore rules.")
}

fn read_rules(dir: &File, path: &Path, name: &str, limit: u64) -> io::Result<Option<String>> {
    let file = match platform::child(dir, path, name, false) {
        Ok(file) => file,
        Err(err) if err.kind() == ErrorKind::NotFound => return Ok(None),
        Err(err) => return Err(err),
    };
    glimpse_core::read_text(&file, limit).map(Some)
}

impl Rules {
    pub fn add(&mut self, dir: &File, path: &Path, prefix_len: usize) -> io::Result<()> {
        if prefix_len == 0 {
            self.exclusions = read_rules(dir, path, ".glimpseignore", MAX_BYTES)
                .and_then(|text| text.map(|text| Group::compile(&text, 0, true)).transpose())
                .map_err(|_| Error::other("Cannot safely apply root .glimpseignore exclusions."))?;
        }
        if let Some(text) =
            read_rules(dir, path, ".gitignore", MAX_BYTES - self.bytes).map_err(|_| invalid())?
        {
            self.bytes += text.len() as u64;
            self.groups.push(Group::compile(&text, prefix_len, false)?);
        }
        Ok(())
    }

    pub fn ignored(&self, relative: &str, directory: bool) -> bool {
        self.exclusions
            .as_ref()
            .is_some_and(|group| group.decision(relative, directory) == Some(true))
            || self
                .groups
                .iter()
                .rev()
                .find_map(|group| group.decision(relative, directory))
                .unwrap_or(false)
    }
}

impl Group {
    fn compile(text: &str, prefix_len: usize, deny_only: bool) -> io::Result<Arc<Self>> {
        let mut patterns = Vec::new();
        let mut rules = Vec::new();
        for (i, line) in text.trim_start_matches('\u{feff}').lines().enumerate() {
            if deny_only
                && (i >= 1024 || line.len() > 4096 || line.starts_with('!') || line.contains('\r'))
            {
                return Err(invalid());
            }
            let mut line = line;
            while line.ends_with(' ') && !line.ends_with("\\ ") {
                line = &line[..line.len() - 1];
            }
            if line.is_empty() || line.starts_with('#') || line == "/" {
                continue;
            }
            let negated = line.starts_with('!');
            let glob = line.strip_prefix('!').unwrap_or(line);
            if glob.is_empty() {
                continue;
            }
            patterns.push(pattern(glob, negated)?);
            rules.push(Rule {
                exclude: !negated,
                directory_only: glob.ends_with('/'),
            });
        }
        let patterns = RegexSetBuilder::new(patterns)
            .size_limit(2 * 1024 * 1024)
            .build()
            .map_err(|_| invalid())?;
        Ok(Arc::new(Self {
            patterns,
            rules,
            prefix_len,
        }))
    }

    fn decision(&self, relative: &str, directory: bool) -> Option<bool> {
        self.patterns
            .matches(&relative[self.prefix_len..])
            .iter()
            .rev()
            .map(|i| &self.rules[i])
            .find(|rule| directory || !rule.directory_only)
            .map(|rule| rule.exclude)
    }
}

fn pattern(glob: &str, negated: bool) -> io::Result<String> {
    let mut result = String::from("^");
    if !negated && cfg!(any(windows, target_os = "macos")) {
        result.push_str("(?i)");
    }
    let body = glob.strip_suffix('/').unwrap_or(glob);
    if !body.contains('/') {
        result.push_str("(?:.*/)?");
    }
    let mut chars = body.strip_prefix('/').unwrap_or(body).chars().peekable();
    let mut component_start = true;
    while let Some(ch) = chars.next() {
        match ch {
            '*' => {
                let mut count = 1;
                while chars.next_if_eq(&'*').is_some() {
                    count += 1;
                }
                if count == 2 && component_start && chars.next_if_eq(&'/').is_some() {
                    result.push_str("(?:.*/)?");
                    continue;
                }
                result.push_str(if count == 2 && component_start && chars.peek().is_none() {
                    ".*"
                } else {
                    "[^/]*"
                });
            }
            '?' => result.push_str("[^/]"),
            '[' => {
                result.push('[');
                if chars.next_if(|c| matches!(c, '!' | '^')).is_some() {
                    result.push_str("^/");
                }
                loop {
                    let c = chars.next().ok_or_else(invalid)?;
                    if c == ']' {
                        break;
                    }
                    if matches!(c, '[' | '/' | '&' | '~' | '\\') {
                        return Err(invalid());
                    }
                    result.push(c);
                }
                result.push(']');
            }
            '\\' => result.push_str(&regex::escape(
                &chars.next().ok_or_else(invalid)?.to_string(),
            )),
            _ => result.push_str(&regex::escape(&ch.to_string())),
        }
        component_start = ch == '/';
    }
    result.push('$');
    Ok(result)
}
