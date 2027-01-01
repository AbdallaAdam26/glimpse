use super::{
    platform,
    scope::{Directory, Root},
};
use serde::Serialize;
use std::{
    io,
    time::{Duration, Instant},
};

#[derive(Default, Serialize)]
pub struct Files {
    pub(super) files: Vec<String>,
    pub(super) truncated: bool,
    #[serde(skip)]
    pub(super) skipped: usize,
}

struct Budget<'a> {
    directories: usize,
    examined: usize,
    files: usize,
    bytes: usize,
    deadline: Instant,
    skip_unreadable: bool,
    include: &'a dyn Fn(&str) -> bool,
}

impl Default for Budget<'_> {
    fn default() -> Self {
        Self {
            skip_unreadable: false,
            include: &|_| true,
            directories: 512,
            examined: 32_768,
            files: 4096,
            bytes: 512 * 1024,
            deadline: Instant::now() + Duration::from_millis(750),
        }
    }
}

pub(super) fn collect(root: &Root, current: impl Fn() -> io::Result<()>) -> io::Result<Files> {
    walk(root, current, Budget::default())
}

pub(super) fn filtered_candidates(
    root: &Root,
    current: impl Fn() -> io::Result<()>,
    include: impl Fn(&str) -> bool,
) -> io::Result<Files> {
    walk(
        root,
        current,
        Budget {
            files: 1024,
            include: &include,
            skip_unreadable: true,
            ..Budget::default()
        },
    )
}

/// Looks through a whole project, for when the reader asked for every match.
pub(super) fn many_candidates(
    root: &Root,
    current: impl Fn() -> io::Result<()>,
    include: impl Fn(&str) -> bool,
    files: usize,
    time: Duration,
) -> io::Result<Files> {
    walk(
        root,
        current,
        Budget {
            files,
            directories: 4096,
            examined: 200_000,
            bytes: 4 * 1024 * 1024,
            include: &include,
            skip_unreadable: true,
            deadline: Instant::now() + time,
        },
    )
}

fn walk(
    root: &Root,
    current: impl Fn() -> io::Result<()>,
    mut budget: Budget<'_>,
) -> io::Result<Files> {
    let mut result = Files::default();
    let dir = root.resolve("")?;
    budget.visit(&dir, &current, &mut result)?;
    result.files.sort_unstable();
    root.verified_root()?;
    current()?;
    Ok(result)
}

impl Budget<'_> {
    fn visit(
        &mut self,
        dir: &Directory,
        current: &impl Fn() -> io::Result<()>,
        result: &mut Files,
    ) -> io::Result<()> {
        current()?;
        if Instant::now() >= self.deadline {
            result.truncated = true;
            return Ok(());
        }
        self.directories -= 1;
        let names = match platform::names(dir.file(), &dir.path) {
            Ok(names) => names,
            Err(_) if self.skip_unreadable && !dir.prefix.is_empty() => {
                result.skipped += 1;
                return Ok(());
            }
            Err(err) => return Err(err),
        };
        for item in names {
            if self.examined == 0 || Instant::now() >= self.deadline {
                result.truncated = true;
                break;
            }
            self.examined -= 1;
            if self.examined.is_multiple_of(64) {
                current()?;
            }
            let name = match item {
                Ok(name) => name,
                Err(_) if self.skip_unreadable => {
                    result.skipped += 1;
                    continue;
                }
                Err(err) => return Err(err),
            };
            let Some(entry) = dir.entry(name) else {
                continue;
            };
            if entry.directory {
                if self.directories == 0 || Instant::now() >= self.deadline {
                    result.truncated = true;
                    break;
                }
                current()?;
                let mut child = dir.clone();
                if let Err(err) = child.descend(&entry.name) {
                    if !self.skip_unreadable {
                        return Err(err);
                    }
                    result.skipped += 1;
                    self.directories -= 1;
                    continue;
                }
                self.visit(&child, current, result)?;
                if result.truncated {
                    break;
                }
            } else if (self.include)(&entry.relative_path) {
                if self.files == 0 || entry.relative_path.len() > self.bytes {
                    result.truncated = true;
                    break;
                }
                self.files -= 1;
                self.bytes -= entry.relative_path.len();
                result.files.push(entry.relative_path);
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests;
