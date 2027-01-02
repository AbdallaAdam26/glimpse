//! Git, through the program the reader already has. Names Glimpse hides stay hidden here too.

use super::{blocking, process, trusted};
use crate::workspace::listed;
use serde::Serialize;
use std::{
    io::{self, Error},
    path::PathBuf,
    time::Duration,
};
use tauri::AppHandle;

const TEXT_LIMIT: u64 = 4 * 1024 * 1024;
const CHANGE_LIMIT: usize = 2000;
const QUICK: Duration = Duration::from_secs(20);
/// Commits can run the project's own checks, and the network can be slow.
const SLOW: Duration = Duration::from_secs(180);

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Change {
    relative_path: String,
    kind: &'static str,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// Nothing when the folder is not on a branch.
    branch: Option<String>,
    upstream: bool,
    ahead: u32,
    behind: u32,
    changes: Vec<Change>,
    /// Changes with names Glimpse leaves out of its list.
    hidden: usize,
    truncated: bool,
}

#[derive(Serialize)]
pub struct Branch {
    name: String,
    current: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Author {
    from: usize,
    to: usize,
    name: String,
    /// Seconds since 1970. Zero means the line isn't saved in Git yet.
    time: i64,
    summary: String,
}

struct Git {
    program: PathBuf,
    folder: PathBuf,
}

impl Git {
    fn new(folder: PathBuf) -> io::Result<Self> {
        let program = process::find("git", &[])
            .ok_or_else(|| Error::other("Git isn’t installed on this computer."))?;
        Ok(Self { program, folder })
    }

    fn run(&self, args: &[&str], input: &[u8], time: Duration) -> io::Result<process::Output> {
        let mut command = process::command(&self.program, &self.folder);
        command
            .args(["-c", "core.quotePath=false"])
            .args(args)
            .env("GIT_TERMINAL_PROMPT", "0")
            .env("GIT_LITERAL_PATHSPECS", "1")
            .env("GIT_OPTIONAL_LOCKS", "0")
            .env("GIT_EDITOR", "true")
            .env("LC_ALL", "C");
        process::run(&mut command, input, time, TEXT_LIMIT)
    }

    fn text(&self, args: &[&str], input: &[u8], time: Duration) -> io::Result<String> {
        let output = self.run(args, input, time)?;
        if !output.ok {
            let said = if output.problem.is_empty() {
                String::from_utf8_lossy(&output.out).trim().to_owned()
            } else {
                output.problem
            };
            return Err(Error::other(plain(&said)));
        }
        String::from_utf8(output.out).map_err(|_| Error::other("This isn’t readable text."))
    }

    /// Where the open folder sits inside the repository, or nothing when there is no repository.
    fn prefix(&self) -> io::Result<Option<String>> {
        let output = self.run(&["rev-parse", "--show-prefix"], b"", QUICK)?;
        Ok(output.ok.then(|| {
            String::from_utf8_lossy(&output.out)
                .trim_end_matches('\n')
                .to_owned()
        }))
    }

    fn status(&self) -> io::Result<Option<Status>> {
        let Some(prefix) = self.prefix()? else {
            return Ok(None);
        };
        let args = [
            "status",
            "--porcelain=v2",
            "--branch",
            "-z",
            "--untracked-files=all",
            "--no-renames",
            "--",
            ".",
        ];
        Ok(Some(read_status(&self.text(&args, b"", QUICK)?, &prefix)))
    }

    fn original(&self, relative: &str) -> io::Result<Option<String>> {
        let name = format!("HEAD:./{relative}");
        let output = self.run(&["cat-file", "blob", &name], b"", QUICK)?;
        Ok(output
            .ok
            .then(|| String::from_utf8(output.out).ok())
            .flatten())
    }

    fn commit(&self, message: &str, paths: &[String]) -> io::Result<()> {
        let message = message.trim();
        if message.is_empty() {
            return Err(Error::other("Write a few words about what changed."));
        }
        if paths.is_empty() {
            return Err(Error::other("Choose at least one file."));
        }
        check(paths)?;
        let with = |args: &[&str], input: &[u8], time| {
            let mut all: Vec<&str> = args.to_vec();
            all.push("--");
            all.extend(paths.iter().map(String::as_str));
            self.text(&all, input, time)
        };
        // Only files Git has never seen need adding. Anything else keeps what was staged, in case this fails.
        let args = ["ls-files", "--others", "-z"];
        let listing = with(&args, b"", QUICK)?;
        let new: Vec<&str> = listing
            .split('\0')
            .filter(|name| paths.iter().any(|path| path == name))
            .collect();
        if !new.is_empty() {
            let args = ["add", "--intent-to-add", "--"];
            self.text(&[&args[..], &new].concat(), b"", QUICK)?;
        }
        let done = with(
            &["commit", "--quiet", "--only", "--file=-"],
            message.as_bytes(),
            SLOW,
        );
        if done.is_err() && !new.is_empty() {
            let _ = self.forget(&new);
        }
        done.map(|_| ())
    }

    /// Takes files out of what the next commit holds, and leaves them on disk.
    fn forget(&self, paths: &[&str]) -> io::Result<()> {
        let args = [
            "rm",
            "--cached",
            "--force",
            "--quiet",
            "--ignore-unmatch",
            "--",
        ];
        self.text(&[&args[..], paths].concat(), b"", QUICK)
            .map(|_| ())
    }

    /// Puts a file back as it was committed. One that never was is only forgotten.
    fn restore(&self, relative: &str) -> io::Result<()> {
        check(&[relative.to_owned()])?;
        let name = format!("HEAD:./{relative}");
        if !self.run(&["cat-file", "-e", &name], b"", QUICK)?.ok {
            return self.forget(&[relative]);
        }
        let args = ["restore", "--source=HEAD", "--staged", "--worktree", "--"];
        self.text(&[&args[..], &[relative]].concat(), b"", QUICK)?;
        Ok(())
    }

    fn branches(&self) -> io::Result<Vec<Branch>> {
        let args = [
            "for-each-ref",
            "--sort=-committerdate",
            "--count=200",
            "--format=%(HEAD)%(refname:short)",
            "refs/heads",
        ];
        Ok(self
            .text(&args, b"", QUICK)?
            .lines()
            .filter_map(|line| {
                Some(Branch {
                    current: line.starts_with('*'),
                    name: line.get(1..)?.to_owned(),
                })
            })
            .collect())
    }

    fn switch(&self, name: &str, create: bool) -> io::Result<()> {
        if name.is_empty() || name.starts_with('-') || name.chars().any(char::is_whitespace) {
            return Err(Error::other(
                "A branch name can’t be empty, have spaces or start with a dash.",
            ));
        }
        let args: &[&str] = if create {
            &["switch", "--quiet", "--create", name]
        } else {
            &["switch", "--quiet", "--no-guess", name]
        };
        self.text(args, b"", QUICK).map(|_| ())
    }

    fn authors(&self, relative: &str, text: &str) -> io::Result<Vec<Author>> {
        check(&[relative.to_owned()])?;
        let args = ["blame", "--porcelain", "--contents", "-", "--", relative];
        Ok(read_authors(&self.text(&args, text.as_bytes(), QUICK)?))
    }
}

fn check(paths: &[String]) -> io::Result<()> {
    if paths.iter().all(|path| listed(path)) {
        return Ok(());
    }
    Err(Error::other("Glimpse leaves that file out of its list."))
}

/// Git's own words, without its prefixes, and a clear sentence for the common ones.
fn plain(said: &str) -> String {
    let has = |part| said.contains(part);
    if has("would be overwritten by checkout") {
        return "Some files have changes that the other branch would replace. Commit them first."
            .into();
    }
    if has("Please tell me who you are") {
        return "Git doesn’t know your name and email yet. Set user.name and user.email in the terminal.".into();
    }
    if has("partial commit during a merge") {
        return "A merge is in progress, so finish this commit in the terminal.".into();
    }
    if has("does not have a commit checked out") {
        return "A file here was replaced by a folder. Commit that in the terminal.".into();
    }
    if has("could not read Username") || has("Permission denied (publickey)") {
        return "Git couldn’t sign in. Run it once in the terminal to sign in.".into();
    }
    if has("Not possible to fast-forward") {
        return "You and the shared branch both have new commits. Combine them in the terminal."
            .into();
    }
    if has("[rejected]") {
        return "The shared branch has newer commits. Pull first.".into();
    }
    let lines: Vec<&str> = said
        .lines()
        .filter(|line| !line.starts_with("hint:"))
        .map(|line| {
            line.trim_start_matches("fatal: ")
                .trim_start_matches("error: ")
        })
        .collect();
    let text = lines.join("\n");
    match text.trim() {
        "" => "Git couldn’t do that.".into(),
        text => text.chars().take(600).collect(),
    }
}

fn read_status(text: &str, prefix: &str) -> Status {
    let mut status = Status::default();
    for record in text.split('\0') {
        if let Some(header) = record.strip_prefix("# branch.") {
            match header.split_once(' ') {
                Some(("head", name)) if name != "(detached)" => {
                    status.branch = Some(name.to_owned());
                }
                Some(("upstream", _)) => status.upstream = true,
                Some(("ab", counts)) => {
                    let mut counts = counts
                        .split(' ')
                        .map(|count| count.trim_start_matches(['+', '-']).parse().unwrap_or(0));
                    status.ahead = counts.next().unwrap_or(0);
                    status.behind = counts.next().unwrap_or(0);
                }
                _ => (),
            }
            continue;
        }
        let mut parts = record.splitn(2, ' ');
        let (Some(kind), Some(rest)) = (parts.next(), parts.next()) else {
            continue;
        };
        let (kind, path) = match kind {
            "?" => ("added", Some(rest)),
            "1" => {
                let kind = match rest.get(..2) {
                    Some(state) if state.contains('D') => "deleted",
                    Some(state) if state.contains('A') => "added",
                    _ => "modified",
                };
                (
                    kind,
                    rest.splitn(8, ' ').nth(7).filter(|_| !rest.is_empty()),
                )
            }
            "u" => ("conflict", rest.splitn(10, ' ').nth(9)),
            _ => continue,
        };
        let Some(path) = path.and_then(|path| path.strip_prefix(prefix)) else {
            continue;
        };
        // A folder here is another repository, which has changes of its own.
        if !listed(path) || path.ends_with('/') {
            status.hidden += 1;
        } else if status.changes.len() == CHANGE_LIMIT {
            status.truncated = true;
        } else {
            status.changes.push(Change {
                relative_path: path.to_owned(),
                kind,
            });
        }
    }
    status
        .changes
        .sort_unstable_by(|a, b| a.relative_path.cmp(&b.relative_path));
    status
}

fn read_authors(text: &str) -> Vec<Author> {
    let mut known: std::collections::HashMap<&str, Author> = Default::default();
    let mut result: Vec<Author> = Vec::new();
    let mut now = ("", 0);
    for line in text.lines() {
        if line.starts_with('\t') {
            let Some(author) = known.get(now.0) else {
                continue;
            };
            match result.last_mut() {
                Some(last)
                    if last.to + 1 == now.1
                        && (&last.name, last.time, &last.summary)
                            == (&author.name, author.time, &author.summary) =>
                {
                    last.to = now.1;
                }
                _ => result.push(Author {
                    from: now.1,
                    to: now.1,
                    ..author.clone()
                }),
            }
            continue;
        }
        let (name, value) = line.split_once(' ').unwrap_or((line, ""));
        if name.len() >= 40 && name.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            let at = value.split(' ').nth(1).and_then(|at| at.parse().ok());
            now = (name, at.unwrap_or(0));
            known.entry(name).or_insert(Author {
                from: 0,
                to: 0,
                name: String::new(),
                time: 0,
                summary: String::new(),
            });
            continue;
        }
        let Some(author) = known.get_mut(now.0) else {
            continue;
        };
        let saved = now.0.bytes().any(|byte| byte != b'0');
        match name {
            "author" if saved => author.name = value.to_owned(),
            "author-time" if saved => author.time = value.parse().unwrap_or(0),
            "summary" if saved => author.summary = value.chars().take(200).collect(),
            _ => (),
        }
    }
    result
}

async fn with_git<T: Send + 'static>(
    app: AppHandle,
    id: String,
    action: impl FnOnce(&Git) -> io::Result<T> + Send + 'static,
) -> Result<T, String> {
    blocking(app, move |app| action(&Git::new(trusted(app, &id)?)?)).await
}

#[tauri::command]
pub async fn git_status(app: AppHandle, id: String) -> Result<Option<Status>, String> {
    with_git(app, id, Git::status).await
}

/// A file as it was in the last commit, or nothing when it is new.
#[tauri::command]
pub async fn git_original(
    app: AppHandle,
    id: String,
    relative_path: String,
) -> Result<Option<String>, String> {
    with_git(app, id, move |git| {
        check(std::slice::from_ref(&relative_path))?;
        git.original(&relative_path)
    })
    .await
}

#[tauri::command]
pub async fn git_commit(
    app: AppHandle,
    id: String,
    message: String,
    paths: Vec<String>,
) -> Result<(), String> {
    with_git(app, id, move |git| git.commit(&message, &paths)).await
}

#[tauri::command]
pub async fn git_restore(app: AppHandle, id: String, relative_path: String) -> Result<(), String> {
    with_git(app, id, move |git| git.restore(&relative_path)).await
}

#[tauri::command]
pub async fn git_branches(app: AppHandle, id: String) -> Result<Vec<Branch>, String> {
    with_git(app, id, Git::branches).await
}

#[tauri::command]
pub async fn git_switch(
    app: AppHandle,
    id: String,
    name: String,
    create: bool,
) -> Result<(), String> {
    with_git(app, id, move |git| git.switch(&name, create)).await
}

#[tauri::command]
pub async fn git_authors(
    app: AppHandle,
    id: String,
    relative_path: String,
    text: String,
) -> Result<Vec<Author>, String> {
    with_git(app, id, move |git| git.authors(&relative_path, &text)).await
}

#[tauri::command]
pub async fn git_sync(app: AppHandle, id: String, push: bool) -> Result<(), String> {
    with_git(app, id, move |git| {
        let args: &[&str] = if !push {
            &["pull", "--quiet", "--ff-only"]
        } else if git.status()?.is_some_and(|status| status.upstream) {
            &["push", "--quiet"]
        } else {
            &["push", "--quiet", "--set-upstream", "origin", "HEAD"]
        };
        git.text(args, b"", SLOW).map(|_| ())
    })
    .await
}

#[tauri::command]
pub async fn git_start(app: AppHandle, id: String) -> Result<(), String> {
    with_git(app, id, |git| {
        git.text(&["init", "--quiet"], b"", QUICK).map(|_| ())
    })
    .await
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::fs;

    fn repository() -> (tempfile::TempDir, Git) {
        let temp = tempfile::tempdir().unwrap();
        let folder = temp.path().canonicalize().unwrap().join("outer/app");
        fs::create_dir_all(&folder).unwrap();
        let outer = Git::new(folder.parent().unwrap().to_owned()).unwrap();
        let run = |args: &[&str]| outer.text(args, b"", QUICK).unwrap();
        run(&["init", "--quiet", "--initial-branch=main"]);
        for (name, value) in [
            ("user.name", "Sam"),
            ("user.email", "sam@example.com"),
            ("commit.gpgsign", "false"),
            ("core.hooksPath", "/dev/null"),
        ] {
            run(&["config", name, value]);
        }
        (temp, Git::new(folder).unwrap())
    }

    fn changes(git: &Git) -> Vec<(String, &'static str)> {
        let status = git.status().unwrap().unwrap();
        status
            .changes
            .into_iter()
            .map(|change| (change.relative_path, change.kind))
            .collect()
    }

    #[test]
    fn a_folder_inside_a_repository_sees_only_its_own_changes() {
        let (_temp, git) = repository();
        let at = |name: &str| git.folder.join(name);
        fs::write(git.folder.parent().unwrap().join("outside.txt"), "x").unwrap();
        fs::write(at("a b.txt"), "one\ntwo\n").unwrap();
        fs::write(at("é.txt"), "one\n").unwrap();
        fs::write(at(".env"), "HIDDEN=1").unwrap();
        let status = git.status().unwrap().unwrap();
        assert_eq!(status.branch.as_deref(), Some("main"));
        assert_eq!(status.hidden, 1);
        assert_eq!(
            changes(&git),
            [("a b.txt".into(), "added"), ("é.txt".into(), "added")]
        );

        assert!(git.commit("  ", &["a b.txt".into()]).is_err());
        assert!(git.commit("x", &[".env".into()]).is_err());
        assert!(git.commit("x", &["../outside.txt".into()]).is_err());
        git.commit("Add a", &["a b.txt".into()]).unwrap();
        assert_eq!(changes(&git), [("é.txt".into(), "added")]);
        assert_eq!(git.original("a b.txt").unwrap().unwrap(), "one\ntwo\n");
        assert_eq!(git.original("é.txt").unwrap(), None);

        fs::write(at("a b.txt"), "one\n2\n").unwrap();
        assert_eq!(changes(&git)[0], ("a b.txt".into(), "modified"));
        let authors = git.authors("a b.txt", "one\n2\n").unwrap();
        assert_eq!(authors.len(), 2);
        assert_eq!(
            (authors[0].name.as_str(), authors[0].summary.as_str()),
            ("Sam", "Add a")
        );
        assert_eq!((authors[1].from, authors[1].time), (2, 0));
        git.restore("a b.txt").unwrap();
        assert_eq!(fs::read_to_string(at("a b.txt")).unwrap(), "one\ntwo\n");

        fs::remove_file(at("a b.txt")).unwrap();
        assert_eq!(changes(&git)[0], ("a b.txt".into(), "deleted"));
        git.commit("Remove a", &["a b.txt".into()]).unwrap();
        assert_eq!(changes(&git), [("é.txt".into(), "added")]);
    }

    #[test]
    fn a_failed_commit_leaves_what_was_staged_alone() {
        use std::os::unix::fs::PermissionsExt;
        let (temp, git) = repository();
        let at = |name: &str| git.folder.join(name);
        fs::write(at("a.txt"), "one\n").unwrap();
        git.commit("Start", &["a.txt".into()]).unwrap();
        let run = |args: &[&str]| git.text(args, b"", QUICK).unwrap();
        let hooks = temp.path().join("hooks");
        fs::create_dir(&hooks).unwrap();
        let hook = hooks.join("pre-commit");
        fs::write(&hook, "#!/bin/sh\nexit 1\n").unwrap();
        fs::set_permissions(&hook, fs::Permissions::from_mode(0o755)).unwrap();
        fs::write(at("a.txt"), "one\nstaged\n").unwrap();
        run(&["add", "a.txt"]);
        fs::write(at("a.txt"), "one\nstaged\nnot staged\n").unwrap();
        fs::write(at("new.txt"), "new\n").unwrap();
        let both = ["a.txt".to_owned(), "new.txt".to_owned()];

        run(&["config", "core.hooksPath", hooks.to_str().unwrap()]);
        assert!(git.commit("x", &both).is_err());
        assert_eq!(run(&["show", ":./a.txt"]), "one\nstaged\n");
        assert_eq!(run(&["ls-files"]), "a.txt\n");

        run(&["config", "core.hooksPath", "/dev/null"]);
        git.commit("x", &both).unwrap();
        assert!(changes(&git).is_empty());
        assert_eq!(run(&["show", "HEAD:./new.txt"]), "new\n");
        assert_eq!(
            git.original("a.txt").unwrap().unwrap(),
            "one\nstaged\nnot staged\n"
        );
    }

    #[test]
    fn staged_files_can_be_committed_and_undone() {
        let (_temp, git) = repository();
        let at = |name: &str| git.folder.join(name);
        let run = |args: &[&str]| git.text(args, b"", QUICK).unwrap();
        fs::write(at("early.txt"), "x").unwrap();
        run(&["add", "early.txt"]);
        // Nothing has been committed yet, so there is nothing to go back to.
        git.restore("early.txt").unwrap();
        assert_eq!(run(&["ls-files"]), "");
        for name in ["a.txt", "b.txt"] {
            fs::write(at(name), "x").unwrap();
        }
        git.commit("Start", &["a.txt".into(), "b.txt".into()])
            .unwrap();
        run(&["rm", "--quiet", "a.txt"]);
        git.commit("Remove a", &["a.txt".into()]).unwrap();
        assert_eq!(run(&["ls-files"]), "b.txt\n");

        fs::write(at("new.txt"), "x").unwrap();
        run(&["add", "new.txt"]);
        fs::remove_file(at("new.txt")).unwrap();
        git.restore("new.txt").unwrap();
        fs::remove_file(at("early.txt")).unwrap();
        assert!(changes(&git).is_empty());
    }

    #[test]
    fn a_folder_in_place_of_a_file_never_brings_its_contents_along() {
        let (_temp, git) = repository();
        let at = |name: &str| git.folder.join(name);
        fs::write(at("config"), "x").unwrap();
        git.commit("Start", &["config".into()]).unwrap();
        fs::remove_file(at("config")).unwrap();
        fs::create_dir(at("config")).unwrap();
        fs::write(at("config/.env"), "HIDDEN=1").unwrap();
        let _ = git.commit("x", &["config".into()]);
        let held = git.text(&["ls-tree", "-r", "--name-only", "HEAD"], b"", QUICK);
        assert!(!held.unwrap().contains(".env"));
    }

    #[test]
    fn branches_switch_and_never_take_options() {
        let (_temp, git) = repository();
        fs::write(git.folder.join("a.txt"), "main\n").unwrap();
        git.commit("Start", &["a.txt".into()]).unwrap();
        git.switch("next", true).unwrap();
        fs::write(git.folder.join("a.txt"), "next\n").unwrap();
        git.commit("Next", &["a.txt".into()]).unwrap();
        fs::write(git.folder.join("a.txt"), "unsaved\n").unwrap();
        let said = git.switch("main", false).unwrap_err().to_string();
        assert!(said.contains("Commit them first"), "{said}");
        git.restore("a.txt").unwrap();
        git.switch("main", false).unwrap();
        assert_eq!(
            fs::read_to_string(git.folder.join("a.txt")).unwrap(),
            "main\n"
        );
        let names: Vec<_> = git
            .branches()
            .unwrap()
            .into_iter()
            .map(|branch| (branch.name, branch.current))
            .collect();
        assert_eq!(names.len(), 2);
        assert!(names.contains(&("main".into(), true)));
        assert!(git.switch("--orphan", false).is_err());
        assert!(git.switch("nowhere", false).is_err());
    }

    #[test]
    fn a_plain_folder_has_no_status() {
        let temp = tempfile::tempdir().unwrap();
        let git = Git::new(temp.path().canonicalize().unwrap()).unwrap();
        assert!(git.status().unwrap().is_none());
    }
}
