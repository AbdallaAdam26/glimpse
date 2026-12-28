use super::{
    Action, Browser, Key, Position,
    find::{Kind, QUERY_LIMIT, Results},
    quick::Quick,
};
use crate::display::{crop, escape};
use unicode_segmentation::UnicodeSegmentation;
use unicode_width::UnicodeWidthStr;

pub(super) enum Mode {
    Local,
    Quick(Quick),
    Find(Kind, Option<Results>),
}

pub(super) struct Filter {
    pub mode: Mode,
    query: String,
    pub matches: Vec<usize>,
    pub position: Position,
}

impl Filter {
    pub fn new(count: usize, selected: usize) -> Self {
        Self {
            mode: Mode::Local,
            query: String::new(),
            matches: (0..count).collect(),
            position: Position { selected, top: 0 },
        }
    }

    pub fn quick(scan: Quick) -> Self {
        let mut filter = Self::new(scan.len(), 0);
        filter.mode = Mode::Quick(scan);
        filter
    }

    pub fn find(kind: Kind) -> Self {
        Self {
            mode: Mode::Find(kind, None),
            ..Self::new(0, 0)
        }
    }

    pub fn title(&self) -> Option<(&'static str, bool)> {
        match &self.mode {
            Mode::Local => None,
            Mode::Quick(scan) => Some(("Quick Open", scan.partial)),
            Mode::Find(kind, results) => {
                Some((kind.title(), results.as_ref().is_some_and(|r| r.partial)))
            }
        }
    }

    pub fn pending(&self) -> bool {
        matches!(self.mode, Mode::Find(_, None))
    }

    pub fn prompt(&self, width: usize) -> String {
        let prompt = if self.query.len() > QUERY_LIMIT {
            "Limit 256 bytes · Backspace to edit".into()
        } else {
            format!("/{}▏", self.query)
        };
        crop(
            &prompt,
            escape(&prompt).width().saturating_sub(width),
            width,
        )
    }

    fn edit(&mut self, key: Key, browser: &Browser) {
        match key {
            Key::Char(c)
                if !c.is_control()
                    && (self.query.len() + c.len_utf8() <= QUERY_LIMIT
                        || (matches!(self.mode, Mode::Find(..))
                            && self.query.len() <= QUERY_LIMIT)) =>
            {
                self.query.push(c);
            }
            Key::Backspace => {
                let Some((start, _)) = self.query.grapheme_indices(true).next_back() else {
                    return;
                };
                self.query.truncate(start);
            }
            _ => return,
        }
        self.matches.clear();
        self.position = Position::default();
        if let Mode::Find(_, results) = &mut self.mode {
            *results = None;
            return;
        }
        let needle = self.query.to_lowercase();
        let pins = &browser.pins;
        let entries = &browser.page.listing.entries;
        let count = if let Mode::Quick(scan) = &self.mode {
            scan.len()
        } else if pins.visible {
            pins.len()
        } else {
            entries.len()
        };
        self.matches.extend((0..count).filter(|&i| {
            let label = if let Mode::Quick(scan) = &self.mode {
                scan.path(i)
            } else if pins.visible {
                pins.path(i)
            } else {
                &entries[i].name
            };
            label.to_lowercase().contains(&needle)
        }));
    }
}

impl Browser {
    pub(super) fn filter_key(&mut self, key: Key) -> Action {
        let Some(mut filter) = self.filter.take() else {
            return Action::Stay;
        };
        match key {
            Key::Escape => return Action::Stay,
            Key::Enter if let Mode::Find(kind, None) = filter.mode => {
                match Results::search(&self.root, &filter.query, kind) {
                    Ok(results) => {
                        filter.matches = (0..results.len()).collect();
                        filter.mode = Mode::Find(kind, Some(results));
                    }
                    Err(err) => self.notice = Some(err.to_string()),
                }
            }
            Key::Enter => {
                if let Some(&index) = filter.matches.get(filter.position.selected) {
                    let result = match &filter.mode {
                        Mode::Find(_, Some(results)) => {
                            results.open(&self.root, index, &filter.query)
                        }
                        Mode::Quick(scan) => scan.open(&self.root, index),
                        Mode::Local => {
                            let previous =
                                std::mem::replace(&mut self.position().0.selected, index);
                            self.enter()
                                .inspect_err(|_| self.position().0.selected = previous)
                        }
                        Mode::Find(_, None) => unreachable!(),
                    };
                    match result {
                        Ok(action) => return action,
                        Err(err) => self.notice = Some(format!("Cannot open: {err}")),
                    }
                }
            }
            _ => filter.edit(key, self),
        }
        self.filter = Some(filter);
        Action::Stay
    }
}
