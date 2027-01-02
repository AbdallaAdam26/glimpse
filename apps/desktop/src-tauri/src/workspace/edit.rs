//! Finding every match in the folder, and changing several files together.

use super::{Root, Workspace, denied, scan, search};
use glimpse_core::{SOURCE_LIMIT, check_text, read_text};
use regex::{NoExpand, Regex, RegexBuilder};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::{self, Error, Write},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};
use tempfile::NamedTempFile;

const MATCH_LIMIT: usize = 2000;
const LINE_LIMIT: usize = 2000;
const FILE_LIMIT: usize = 4096;
const CHANGE_LIMIT: usize = 1000;
const TIME: Duration = Duration::from_secs(8);
const MAX_BYTES: u64 = 96 * 1024 * 1024;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Query {
    text: String,
    replacement: String,
    match_case: bool,
    whole_word: bool,
    regex: bool,
    /// Only paths containing one of these, separated by commas.
    include: String,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
struct Match {
    line: usize,
    /// Where the match starts and ends in the line, as the page counts.
    from: usize,
    to: usize,
    text: String,
    replacement: String,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
struct Found {
    relative_path: String,
    matches: Vec<Match>,
}

#[derive(Serialize, Default, Debug)]
pub struct Everything {
    files: Vec<Found>,
    truncated: bool,
    skipped: usize,
}

fn pattern(query: &Query) -> io::Result<Regex> {
    if query.text.is_empty() || query.text.len() > 1000 || query.text.contains(['\n', '\r']) {
        return Err(Error::other("Search for a single line of text."));
    }
    let mut source = if query.regex {
        query.text.clone()
    } else {
        regex::escape(&query.text)
    };
    if query.whole_word {
        source = format!(r"\b(?:{source})\b");
    }
    RegexBuilder::new(&source)
        .case_insensitive(!query.match_case)
        .size_limit(1 << 20)
        .build()
        .map_err(|_| Error::other("That pattern isn’t complete."))
}

/// `$1x` should mean the first group and then an x, as it does in other editors.
fn expandable(replacement: &str) -> String {
    Regex::new(r"\$(\d+|&)")
        .map(|group| {
            group
                .replace_all(replacement, |found: &regex::Captures<'_>| {
                    format!("${{{}}}", found[1].replace('&', "0"))
                })
                .into_owned()
        })
        .unwrap_or_else(|_| replacement.to_owned())
}

pub(super) fn find(
    root: &Root,
    query: &Query,
    current: impl Fn() -> io::Result<()>,
) -> io::Result<Everything> {
    let pattern = pattern(query)?;
    let expanded = expandable(&query.replacement);
    let wanted: Vec<&str> = query
        .include
        .split(',')
        .map(|part| part.trim().trim_start_matches('*'))
        .filter(|part| !part.is_empty())
        .collect();
    let include = |path: &str| wanted.is_empty() || wanted.iter().any(|part| path.contains(part));
    let deadline = Instant::now() + TIME;
    let candidates = scan::many_candidates(root, &current, include, FILE_LIMIT, TIME / 2)?;
    let (mut result, mut count) = (Everything::default(), 0);
    let (truncated, skipped) = search::visit(
        root,
        candidates,
        &current,
        deadline,
        MAX_BYTES,
        SOURCE_LIMIT,
        |file| {
            let mut matches = Vec::new();
            for (index, line) in file.text.split('\n').enumerate() {
                let line = line.strip_suffix('\r').unwrap_or(line);
                if line.len() > LINE_LIMIT {
                    continue;
                }
                for found in pattern.captures_iter(line) {
                    let Some(all) = found.get(0).filter(|all| !all.is_empty()) else {
                        continue;
                    };
                    let units = |to: usize| line[..to].encode_utf16().count();
                    let mut replacement = String::new();
                    if query.regex {
                        found.expand(&expanded, &mut replacement);
                    } else {
                        use regex::Replacer;
                        NoExpand(&query.replacement).replace_append(&found, &mut replacement);
                    }
                    matches.push(Match {
                        line: index + 1,
                        from: units(all.start()),
                        to: units(all.end()),
                        text: line.to_owned(),
                        replacement,
                    });
                    count += 1;
                    if count == MATCH_LIMIT {
                        break;
                    }
                }
                if count == MATCH_LIMIT {
                    break;
                }
            }
            if !matches.is_empty() {
                result.files.push(Found {
                    relative_path: file.relative_path,
                    matches,
                });
            }
            count < MATCH_LIMIT
        },
    )?;
    result.truncated = truncated;
    result.skipped = skipped;
    Ok(result)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Rewrite {
    pub relative_path: String,
    original: String,
    text: String,
}

impl Workspace {
    /// Writes several files, or none of them. Each must still hold the text the page last saw.
    pub(super) fn rewrite(
        &self,
        id: &str,
        changes: &[Rewrite],
        open: impl Fn(&std::path::Path) -> bool,
    ) -> io::Result<()> {
        if changes.len() > CHANGE_LIMIT {
            return Err(Error::other("That changes too many files at once."));
        }
        let root = self.current(id)?;
        let mut staged: Vec<(NamedTempFile, PathBuf, &Rewrite)> = Vec::new();
        for change in changes {
            let name = &change.relative_path;
            let because = |reason: &str| Error::other(format!("{name} {reason}"));
            check_text(&change.text, SOURCE_LIMIT)?;
            let (path, handle) = root
                .verified_file(name)
                .map_err(|_| because("can’t be changed here."))?;
            if open(&path) {
                return Err(because("is open in a tab. Try again."));
            }
            if read_text(handle.as_file(), SOURCE_LIMIT)? != change.original {
                return Err(because("changed on disk. Search again."));
            }
            let permissions = handle.as_file().metadata()?.permissions();
            if permissions.readonly() {
                return Err(because("is read-only."));
            }
            staged.push((stage(&path, &change.text, permissions)?, path, change));
        }
        let mut done: Vec<&Rewrite> = Vec::new();
        for (file, path, change) in staged {
            // Writing the others took a while, so this looks once more right before replacing.
            let replaced = self
                .holds(id, change, &change.original)
                .and_then(|_| file.persist(path).map_err(|error| error.error));
            let Err(error) = replaced else {
                done.push(change);
                continue;
            };
            let stuck: Vec<&str> = done
                .into_iter()
                .filter(|change| self.put_back(id, change).is_err())
                .map(|change| change.relative_path.as_str())
                .collect();
            return Err(if stuck.is_empty() {
                error
            } else {
                Error::other(format!(
                    "{error} These were changed already and couldn’t be put back: {}.",
                    stuck.join(", ")
                ))
            });
        }
        Ok(())
    }

    /// Where a file is, as long as it still holds this text.
    fn holds(
        &self,
        id: &str,
        change: &Rewrite,
        text: &str,
    ) -> io::Result<(PathBuf, fs::Permissions)> {
        let name = &change.relative_path;
        let (path, handle) = self.current(id)?.verified_file(name)?;
        if read_text(handle.as_file(), SOURCE_LIMIT)? != text {
            return Err(Error::other(format!(
                "{name} changed on disk. Search again."
            )));
        }
        Ok((path, handle.as_file().metadata()?.permissions()))
    }

    fn put_back(&self, id: &str, change: &Rewrite) -> io::Result<()> {
        let (path, permissions) = self.holds(id, change, &change.text)?;
        stage(&path, &change.original, permissions)?
            .persist(path)
            .map(|_| ())
            .map_err(|error| error.error)
    }
}

/// Writes a text beside a file, ready to take its place.
fn stage(path: &Path, text: &str, permissions: fs::Permissions) -> io::Result<NamedTempFile> {
    let mut file = NamedTempFile::new_in(path.parent().ok_or_else(denied)?)?;
    file.write_all(text.as_bytes())?;
    file.as_file().set_permissions(permissions)?;
    file.as_file().sync_all()?;
    Ok(file)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder() -> (tempfile::TempDir, Workspace, String) {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().canonicalize().unwrap().join("app");
        fs::create_dir(&path).unwrap();
        fs::write(path.join("a.txt"), "total = Total\r\né total(x)\n").unwrap();
        fs::write(path.join("b.md"), "subtotal\n").unwrap();
        fs::write(path.join("secret.txt"), "total\n").unwrap();
        let mut workspace = Workspace::default();
        let id = workspace.select(Some(path)).unwrap().unwrap().id;
        (temp, workspace, id)
    }

    fn query(text: &str) -> Query {
        Query {
            text: text.into(),
            replacement: "sum".into(),
            match_case: false,
            whole_word: false,
            regex: false,
            include: String::new(),
        }
    }

    fn seen(workspace: &Workspace, id: &str, query: Query) -> Vec<(String, usize, usize, String)> {
        let found = find(workspace.current(id).unwrap(), &query, || Ok(())).unwrap();
        found
            .files
            .into_iter()
            .flat_map(|file| {
                let path = file.relative_path;
                file.matches
                    .into_iter()
                    .map(move |m| (path.clone(), m.line, m.from, m.replacement))
            })
            .collect()
    }

    #[test]
    fn every_match_is_found_and_hidden_files_stay_hidden() {
        let (_temp, workspace, id) = folder();
        let all = seen(&workspace, &id, query("total"));
        assert_eq!(all.len(), 4);
        // An accent is one step for the page, whatever it takes on disk.
        assert_eq!(all[2], ("a.txt".into(), 2, 2, "sum".into()));
        let exact = Query {
            match_case: true,
            whole_word: true,
            ..query("total")
        };
        assert_eq!(seen(&workspace, &id, exact).len(), 2);
        let some = Query {
            include: "*.md, nothing".into(),
            ..query("total")
        };
        assert_eq!(seen(&workspace, &id, some).len(), 1);
        let groups = Query {
            regex: true,
            replacement: "$1s[$&]".into(),
            ..query(r"(tot)al\(")
        };
        assert_eq!(seen(&workspace, &id, groups)[0].3, "tots[total(]");
        let plain = Query {
            replacement: "$1".into(),
            ..query("subtotal")
        };
        assert_eq!(seen(&workspace, &id, plain)[0].3, "$1");
        let broken = Query {
            regex: true,
            ..query("(")
        };
        assert!(find(workspace.current(&id).unwrap(), &broken, || Ok(())).is_err());
    }

    #[test]
    fn a_change_that_stops_halfway_is_taken_back() {
        let (temp, workspace, id) = folder();
        let at = |name: &str| temp.path().join("app").join(name);
        fs::write(at("c.txt"), "c").unwrap();
        let read = |name: &str| fs::read_to_string(at(name)).unwrap();
        let a = read("a.txt");
        let change = |name: &str, original: &str| Rewrite {
            relative_path: name.into(),
            original: original.into(),
            text: "new".into(),
        };
        let all = [
            change("a.txt", &a),
            change("b.md", "subtotal\n"),
            change("c.txt", "c"),
        ];
        // The second file changes while the third one is being prepared.
        let meanwhile = |path: &Path| {
            if path.ends_with("c.txt") {
                fs::write(at("b.md"), "edited elsewhere").unwrap();
            }
            false
        };
        let said = workspace.rewrite(&id, &all, meanwhile).unwrap_err();
        assert!(said.to_string().contains("b.md changed on disk"), "{said}");
        assert_eq!(read("a.txt"), a);
        assert_eq!(read("b.md"), "edited elsewhere");
        assert_eq!(read("c.txt"), "c");
    }

    #[test]
    fn several_files_change_together_or_not_at_all() {
        let (temp, workspace, id) = folder();
        let read = |name: &str| fs::read_to_string(temp.path().join("app").join(name)).unwrap();
        let change = |name: &str, original: &str| Rewrite {
            relative_path: name.into(),
            original: original.into(),
            text: "new".into(),
        };
        let a = read("a.txt");
        let never = |_: &std::path::Path| false;
        for other in [
            change("b.md", "old words"),
            change("secret.txt", "total\n"),
            change("../x", ""),
        ] {
            assert!(
                workspace
                    .rewrite(&id, &[change("a.txt", &a), other], never)
                    .is_err()
            );
            assert_eq!(read("a.txt"), a);
        }
        let both = [change("a.txt", &a), change("b.md", "subtotal\n")];
        assert!(
            workspace
                .rewrite(&id, &both, |path| path.ends_with("b.md"))
                .is_err()
        );
        workspace.rewrite(&id, &both, never).unwrap();
        assert_eq!((read("a.txt"), read("b.md")), ("new".into(), "new".into()));
        assert_eq!(fs::read_dir(temp.path().join("app")).unwrap().count(), 3);
    }
}
