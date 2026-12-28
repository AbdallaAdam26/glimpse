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
    files: Vec<String>,
    truncated: bool,
}

struct Budget {
    directories: usize,
    examined: usize,
    files: usize,
    bytes: usize,
    deadline: Instant,
}

impl Default for Budget {
    fn default() -> Self {
        Self {
            directories: 512,
            examined: 32_768,
            files: 4096,
            bytes: 512 * 1024,
            deadline: Instant::now() + Duration::from_millis(750),
        }
    }
}

pub(super) fn collect(root: &Root, current: impl Fn() -> io::Result<()>) -> io::Result<Files> {
    let mut budget = Budget::default();
    let mut result = Files::default();
    let dir = root.resolve("")?;
    budget.visit(&dir, &current, &mut result)?;
    result.files.sort_unstable();
    root.verified_root()?;
    current()?;
    Ok(result)
}

impl Budget {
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
        for item in platform::names(dir.file(), &dir.path)? {
            if self.examined == 0 || Instant::now() >= self.deadline {
                result.truncated = true;
                break;
            }
            self.examined -= 1;
            if self.examined.is_multiple_of(64) {
                current()?;
            }
            let Some(entry) = dir.entry(item?) else {
                continue;
            };
            if entry.directory {
                if self.directories == 0 || Instant::now() >= self.deadline {
                    result.truncated = true;
                    break;
                }
                current()?;
                let mut child = dir.clone();
                child.descend(&entry.name)?;
                self.visit(&child, current, result)?;
                if result.truncated {
                    break;
                }
            } else {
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
