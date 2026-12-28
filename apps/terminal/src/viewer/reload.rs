use super::{Key, Viewer};
use std::io;

pub struct Location {
    row: usize,
    offset: usize,
    level: Option<u8>,
}

impl Viewer<'_> {
    pub fn wants_reload(&self, key: &Key) -> bool {
        *key == Key::Char('r')
            && self.isolation.is_none()
            && !self.help.open
            && self.picker.is_none()
            && self.callers.is_none()
            && self.draft.is_none()
            && self.line_prompt.is_none()
    }

    pub fn reload(&mut self, result: io::Result<String>) -> Option<(String, Location)> {
        match result {
            Err(err) => self.notice = Some(format!("Cannot reload — {err}")),
            Ok(text) if text == self.text => self.notice = Some("Already up to date".into()),
            Ok(text) => {
                let location = Location {
                    row: self.row,
                    offset: self.position().saturating_sub(self.top),
                    level: self.reading.as_ref().map(|r| r.level),
                };
                return Some((text, location));
            }
        }
        None
    }

    pub fn restore(&mut self, location: Location) {
        self.row = location.row.min(self.starts.len() - 1);
        if let Some(reading) = &mut self.reading {
            reading.level = location.level.unwrap_or(4);
            let reveal = (reading.owner(self.row) != Some(self.row)).then_some(self.row);
            reading.project(self.starts.len(), reveal);
        }
        self.top = self.position().saturating_sub(location.offset);
        self.notice = Some("Reloaded".into());
    }
}
