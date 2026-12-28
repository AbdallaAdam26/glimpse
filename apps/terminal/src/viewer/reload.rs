use super::{Key, Viewer};
use std::io;

#[derive(Debug, PartialEq, Eq)]
pub struct Place {
    pub row: usize,
    pub level: Option<u8>,
}

pub struct Location {
    place: Place,
    offset: usize,
}

impl Viewer<'_> {
    pub fn wants_reload(&self, key: &Key) -> bool {
        *key == Key::Char('r')
            && self.isolation.is_none()
            && !self.help.open
            && self.palette.is_none()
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
                    place: self.place(),
                    offset: self.position().saturating_sub(self.top),
                };
                return Some((text, location));
            }
        }
        None
    }

    pub fn place(&self) -> Place {
        let reading = self
            .reading
            .as_ref()
            .or_else(|| self.isolation.as_ref().map(|block| &block.reading));
        Place {
            row: self.row,
            level: reading.map(|r| r.level),
        }
    }

    pub fn resume(&mut self, place: Place) {
        self.row = place.row.min(self.starts.len() - 1);
        if let Some(reading) = &mut self.reading {
            reading.level = place.level.unwrap_or(4);
            let reveal = (reading.owner(self.row) != Some(self.row)).then_some(self.row);
            reading.project(self.starts.len(), reveal);
        }
    }

    pub fn restore(&mut self, location: Location) {
        self.resume(location.place);
        self.top = self.position().saturating_sub(location.offset);
        self.notice = Some("Reloaded".into());
    }
}
