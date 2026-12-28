use super::{Action, Browser, Key, Position};
use crate::display::{crop, escape};
use unicode_segmentation::UnicodeSegmentation;
use unicode_width::UnicodeWidthStr;

pub(super) struct Filter {
    query: String,
    pub matches: Vec<usize>,
    pub position: Position,
}

impl Filter {
    pub fn new(count: usize, selected: usize) -> Self {
        Self {
            query: String::new(),
            matches: (0..count).collect(),
            position: Position { selected, top: 0 },
        }
    }

    pub fn prompt(&self, width: usize) -> String {
        let prompt = format!("/{}▏", self.query);
        crop(
            &prompt,
            escape(&prompt).width().saturating_sub(width),
            width,
        )
    }

    fn edit(&mut self, key: Key, browser: &Browser) {
        match key {
            Key::Char(c) if !c.is_control() && self.query.len() + c.len_utf8() <= 256 => {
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
        let needle = self.query.to_lowercase();
        let pins = &browser.pins;
        let entries = &browser.page.listing.entries;
        let count = if pins.visible {
            pins.len()
        } else {
            entries.len()
        };
        self.matches.clear();
        self.matches.extend((0..count).filter(|&i| {
            let label = if pins.visible {
                pins.path(i)
            } else {
                &entries[i].name
            };
            label.to_lowercase().contains(&needle)
        }));
        self.position = Position::default();
    }
}

impl Browser {
    pub(super) fn filter_key(&mut self, key: Key) -> Action {
        let Some(mut filter) = self.filter.take() else {
            return Action::Stay;
        };
        match key {
            Key::Escape => return Action::Stay,
            Key::Enter => {
                if let Some(&index) = filter.matches.get(filter.position.selected) {
                    let previous = std::mem::replace(&mut self.position().0.selected, index);
                    match self.enter() {
                        Ok(action) => return action,
                        Err(err) => {
                            self.position().0.selected = previous;
                            self.notice = Some(format!("Cannot open: {err}"));
                        }
                    }
                }
            }
            _ => filter.edit(key, self),
        }
        self.filter = Some(filter);
        Action::Stay
    }
}
