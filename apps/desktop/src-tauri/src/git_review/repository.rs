use super::{
    Comparison, ResultOf,
    runner::{FAILED, Git, LARGE},
};
use std::{
    io::ErrorKind,
    path::Path,
    time::{Duration, Instant},
};

const MAX_BYTES: usize = 300_000;
const UNSUPPORTED: &str = "HEAD must contain a regular UTF-8 text file.";
const OUTSIDE: &str = "This file is outside a local Git repository.";

fn root(path: &Path) -> ResultOf<&Path> {
    let mut found = None;
    for parent in path.ancestors().skip(1) {
        if parent
            .file_name()
            .is_some_and(|part| part.eq_ignore_ascii_case(".git"))
        {
            return Err(OUTSIDE);
        }
        if found.is_some() {
            continue;
        }
        match parent.join(".git").symlink_metadata() {
            Ok(info) if info.is_dir() => found = Some(parent),
            Ok(_) => {
                return Err("Open a file in a standard Git checkout with a local .git directory.");
            }
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            Err(_) => return Err(FAILED),
        }
    }
    found.ok_or(OUTSIDE)
}

fn oid(value: &str) -> ResultOf<&str> {
    if matches!(value.len(), 40 | 64) && value.bytes().all(|b| b.is_ascii_hexdigit()) {
        Ok(value)
    } else {
        Err(FAILED)
    }
}

fn line(bytes: Vec<u8>) -> ResultOf<String> {
    let mut value = String::from_utf8(bytes).map_err(|_| FAILED)?;
    if value.pop() != Some('\n') || value.is_empty() || value.contains(char::is_control) {
        return Err(FAILED);
    }
    Ok(value)
}

fn head(git: &Git) -> ResultOf<(Option<String>, Option<String>)> {
    let reference = git
        .run(&["symbolic-ref", "--quiet", "HEAD"], 1024)?
        .map(line)
        .transpose()?;
    let branch = reference
        .as_deref()
        .map(|name| {
            name.strip_prefix("refs/heads/")
                .map(str::to_owned)
                .ok_or(FAILED)
        })
        .transpose()?;
    let commit = git
        .run(&["rev-parse", "--verify", "--quiet", "HEAD"], 66)?
        .map(line)
        .transpose()?;
    if let Some(hash) = &commit {
        oid(hash)?;
    } else {
        let name = reference.as_deref().ok_or(FAILED)?;
        if git
            .run(&["show-ref", "--verify", "--quiet", name], 0)?
            .is_some()
        {
            return Err(FAILED);
        }
    }
    Ok((branch, commit))
}

fn blob(git: &Git, commit: &str, name: &str) -> ResultOf<Option<String>> {
    let entry = git
        .run(
            &["ls-tree", "-z", "--full-tree", commit, "--", name],
            name.len() + 128,
        )?
        .ok_or(FAILED)?;
    if entry.is_empty() {
        return Ok(None);
    }
    let record = std::str::from_utf8(&entry).map_err(|_| FAILED)?;
    let (info, path) = record.split_once('\t').ok_or(FAILED)?;
    if path.strip_suffix('\0') != Some(name) {
        return Err(FAILED);
    }
    let id = oid(info
        .strip_prefix("100644 blob ")
        .or_else(|| info.strip_prefix("100755 blob "))
        .ok_or(UNSUPPORTED)?)?;
    let size = line(git.run(&["cat-file", "-s", id], 32)?.ok_or(FAILED)?)?
        .parse::<usize>()
        .map_err(|_| FAILED)?;
    if size > MAX_BYTES {
        return Err(LARGE);
    }
    let bytes = git
        .run(&["cat-file", "blob", id], MAX_BYTES)?
        .ok_or(FAILED)?;
    if bytes.len() != size {
        return Err(FAILED);
    }
    let text = String::from_utf8(bytes).map_err(|_| UNSUPPORTED)?;
    glimpse_core::check_text(&text, MAX_BYTES as u64).map_err(|_| UNSUPPORTED)?;
    Ok(Some(text))
}

pub(super) fn read(path: &Path) -> ResultOf<Comparison> {
    let git = Git {
        deadline: Instant::now() + Duration::from_secs(3),
        root: root(path)?,
    };
    let name = path
        .strip_prefix(git.root)
        .ok()
        .and_then(Path::to_str)
        .ok_or(FAILED)?;
    let (branch, commit) = head(&git)?;
    let text = match &commit {
        Some(id) => blob(&git, id, name)?,
        None => None,
    };
    let (latest_branch, latest_commit) = head(&git)?;
    if branch != latest_branch || commit != latest_commit {
        return Err("HEAD changed during comparison. Try again.");
    }
    Ok(Comparison {
        branch,
        commit,
        text,
    })
}
