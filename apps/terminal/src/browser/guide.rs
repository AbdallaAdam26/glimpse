mod intro;
mod rank;
mod render;

use super::{Action, Browser, Key, Root, quick::Quick};
use std::{fs::File, io};

struct Step {
    file: usize,
    reason: String,
    _identity: File,
}

pub(super) struct Guide {
    scan: Quick,
    steps: Vec<Step>,
    description: Option<String>,
    selected: usize,
    partial: bool,
}

impl Guide {
    pub fn load(root: &Root) -> io::Result<Self> {
        let scan = Quick::scan(root)?;
        let mut partial = scan.partial;
        let mut steps = Vec::new();
        let mut description = None;
        for pick in rank::select((0..scan.len()).map(|i| scan.path(i))) {
            let Ok(identity) = scan.hold(root, pick.file) else {
                partial = true;
                continue;
            };
            if pick.intro {
                match scan.read(root, pick.file, |size| {
                    if size > 64 * 1024 {
                        Err(io::Error::other("README too large"))
                    } else {
                        Ok(())
                    }
                }) {
                    Ok((_, text)) => description = intro::extract(&text, &mut partial),
                    Err(_) => partial = true,
                }
            }
            steps.push(Step {
                file: pick.file,
                reason: pick.reason,
                _identity: identity,
            });
        }
        root.verify()?;
        Ok(Self {
            scan,
            steps,
            description,
            selected: 0,
            partial,
        })
    }
}

impl Browser {
    pub(super) fn guide_key(&mut self, key: Key) -> Action {
        let Some(guide) = &mut self.guide else {
            return Action::Stay;
        };
        let last = guide.steps.len().saturating_sub(1);
        match key {
            Key::Quit | Key::Char('Q') => return Action::Quit,
            Key::Escape | Key::Char('q' | 'i') => self.guide = None,
            Key::Down | Key::Char('j') => guide.selected = (guide.selected + 1).min(last),
            Key::Up | Key::Char('k') => guide.selected = guide.selected.saturating_sub(1),
            Key::Home | Key::PageUp | Key::Char('g') => guide.selected = 0,
            Key::End | Key::PageDown | Key::Char('G') => guide.selected = last,
            Key::Enter if let Some(step) = guide.steps.get(guide.selected) => {
                match guide.scan.open(&self.root, step.file) {
                    Ok(action) => {
                        self.guide = None;
                        return action;
                    }
                    Err(err) => self.notice = Some(format!("Cannot open: {err}")),
                }
            }
            _ => {}
        }
        Action::Stay
    }
}

#[cfg(test)]
mod tests;
