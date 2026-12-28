use super::platform;
use regex::{RegexSet, RegexSetBuilder};
use std::{
    fs::File,
    io::{self, Error, ErrorKind, Read},
    path::Path,
    sync::Arc,
};

const MAX_BYTES: u64 = 64 * 1024;

#[derive(Clone, Default)]
pub(super) struct Rules {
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

impl Rules {
    pub fn add(&mut self, dir: &File, path: &Path, prefix_len: usize) -> io::Result<()> {
        let file = match platform::child(dir, path, ".gitignore", false) {
            Ok(file) => file,
            Err(err) if err.kind() == ErrorKind::NotFound => return Ok(()),
            Err(_) => return Err(invalid()),
        };
        let mut text = String::new();
        self.bytes += file
            .take(MAX_BYTES - self.bytes + 1)
            .read_to_string(&mut text)
            .map_err(|_| invalid())? as u64;
        if self.bytes > MAX_BYTES || text.contains('\0') {
            return Err(invalid());
        }
        let mut patterns = Vec::new();
        let mut rules = Vec::new();
        for line in text.trim_start_matches('\u{feff}').lines() {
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
        self.groups.push(Arc::new(Group {
            patterns,
            rules,
            prefix_len,
        }));
        Ok(())
    }

    pub fn ignored(&self, relative: &str, directory: bool) -> bool {
        self.groups
            .iter()
            .rev()
            .find_map(|group| {
                let matches = group.patterns.matches(&relative[group.prefix_len..]);
                matches
                    .iter()
                    .rev()
                    .map(|i| &group.rules[i])
                    .find(|rule| directory || !rule.directory_only)
                    .map(|rule| rule.exclude)
            })
            .unwrap_or(false)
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
