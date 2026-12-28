use super::{Action, Entry, Root, Source};
use std::{
    collections::VecDeque,
    io,
    rc::Rc,
    time::{Duration, Instant},
};

struct Candidate {
    path: String,
    trail: Rc<[Entry]>,
    entry: Entry,
}

#[derive(Default)]
pub(super) struct Quick {
    files: Vec<Candidate>,
    pub partial: bool,
}

struct Budget {
    directories: usize,
    records: usize,
    files: usize,
    bytes: usize,
    deadline: Instant,
}

impl Default for Budget {
    fn default() -> Self {
        Self {
            directories: 256,
            records: 32768,
            files: 4096,
            bytes: 512 * 1024,
            deadline: Instant::now() + Duration::from_millis(500),
        }
    }
}

impl Quick {
    pub fn scan(root: &Root) -> io::Result<Self> {
        Self::collect(root, Budget::default())
    }

    fn collect(root: &Root, mut budget: Budget) -> io::Result<Self> {
        let mut result = Self::default();
        let mut queue = VecDeque::from([(Vec::new(), String::new())]);
        budget.directories -= 1;
        'scan: while let Some((trail, prefix)) = queue.pop_front() {
            if budget.records == 0 || Instant::now() >= budget.deadline {
                result.partial = true;
                break;
            }
            let listing = root.list_while(&trail, || {
                if budget.records == 0 || Instant::now() >= budget.deadline {
                    return false;
                }
                budget.records -= 1;
                true
            });
            let listing = match listing {
                Ok(listing) => listing,
                Err(err) if trail.is_empty() => return Err(err),
                Err(_) => {
                    result.partial = true;
                    continue;
                }
            };
            result.partial |= listing.truncated;
            let trail: Rc<[Entry]> = trail.into();
            for entry in listing.entries {
                if entry.folder {
                    if budget.directories == 0 || trail.len() >= super::MAX_DEPTH {
                        result.partial = true;
                        continue;
                    }
                    budget.directories -= 1;
                    let mut child = trail.to_vec();
                    let path = format!("{prefix}{}/", entry.name);
                    child.push(entry);
                    queue.push_back((child, path));
                } else {
                    let path = format!("{prefix}{}", entry.name);
                    if result.files.len() >= budget.files || path.len() > budget.bytes {
                        result.partial = true;
                        break 'scan;
                    }
                    budget.bytes -= path.len();
                    result.files.push(Candidate {
                        path,
                        trail: trail.clone(),
                        entry,
                    });
                }
            }
        }
        root.verify()?;
        result.files.sort_unstable_by(|a, b| a.path.cmp(&b.path));
        Ok(result)
    }

    pub fn len(&self) -> usize {
        self.files.len()
    }

    pub fn path(&self, index: usize) -> &str {
        &self.files[index].path
    }

    pub fn hold(&self, root: &Root, index: usize) -> io::Result<std::fs::File> {
        let file = &self.files[index];
        root.open_file(&file.trail, &file.entry)
    }

    pub fn read(
        &self,
        root: &Root,
        index: usize,
        reserve: impl FnOnce(u64) -> io::Result<()>,
    ) -> io::Result<(Source, String)> {
        let file = &self.files[index];
        Source::read(root, &file.trail, &file.entry, &file.path, reserve)
    }

    pub fn open(&self, root: &Root, index: usize) -> io::Result<Action> {
        let file = &self.files[index];
        Source::open(root, &file.trail, &file.entry, &file.path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn budgets_mark_partial_results() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path();
        fs::create_dir(path.join("src")).unwrap();
        fs::write(path.join("src/a"), "").unwrap();
        fs::write(path.join("abc"), "").unwrap();
        let root = Root::new(path).unwrap();
        for budget in [
            Budget {
                directories: 1,
                ..Budget::default()
            },
            Budget {
                files: 1,
                ..Budget::default()
            },
            Budget {
                bytes: 7,
                ..Budget::default()
            },
            Budget {
                records: 1,
                ..Budget::default()
            },
            Budget {
                deadline: Instant::now(),
                ..Budget::default()
            },
        ] {
            let scan = Quick::collect(&root, budget).unwrap();
            assert!(scan.partial && scan.len() <= 1);
        }
    }
}
