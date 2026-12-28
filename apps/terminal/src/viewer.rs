mod render;

use crate::{display::escape, input::Key};
use unicode_segmentation::UnicodeSegmentation;
use unicode_width::UnicodeWidthStr;

pub struct Viewer<'a> {
    text: &'a str,
    starts: Vec<u32>,
    row: usize,
    top: usize,
    left: usize,
    hit: Option<usize>,
    query: String,
    draft: Option<String>,
    missing: bool,
}

impl<'a> Viewer<'a> {
    pub fn new(text: &'a str) -> Self {
        let mut starts = vec![0];
        for (i, _) in text.match_indices('\n') {
            if i + 1 < text.len() {
                starts.push((i + 1) as u32);
            }
        }
        Self {
            text,
            starts,
            row: 0,
            top: 0,
            left: 0,
            hit: None,
            query: String::new(),
            draft: None,
            missing: false,
        }
    }

    fn line(&self, row: usize) -> &'a str {
        let start = self.starts[row] as usize;
        let end = self
            .starts
            .get(row + 1)
            .map_or(self.text.len(), |n| *n as usize);
        let line = &self.text[start..end];
        line.strip_suffix("\r\n")
            .or_else(|| line.strip_suffix('\n'))
            .unwrap_or(line)
    }

    fn find(&mut self, backwards: bool, include_current: bool) {
        self.hit = None;
        if self.query.is_empty() {
            self.missing = false;
            return;
        }
        let count = self.starts.len();
        for step in 0..count {
            let offset = step + usize::from(!include_current);
            let row = (self.row + if backwards { count - offset } else { offset }) % count;
            let line = self.line(row);
            if let Some(pos) = line.find(&self.query) {
                self.row = row;
                self.hit = Some(escape(&line[..pos]).width());
                self.missing = false;
                return;
            }
        }
        self.missing = true;
    }

    pub fn handle(&mut self, key: Key, page: usize) -> bool {
        if key == Key::Quit {
            return false;
        }
        if let Some(draft) = self.draft.as_mut() {
            match key {
                Key::Escape => self.draft = None,
                Key::Backspace => {
                    if let Some((i, _)) = draft.grapheme_indices(true).next_back() {
                        draft.truncate(i);
                    }
                }
                Key::Enter => {
                    self.query = self.draft.take().unwrap();
                    self.find(false, true);
                }
                Key::Char(c) if !c.is_control() && draft.len() < 1024 => draft.push(c),
                _ => {}
            }
            return true;
        }
        if key != Key::Ignore {
            self.hit = None;
        }
        let last = self.starts.len() - 1;
        match key {
            Key::Char('q' | 'Q') => return false,
            Key::Char('j') | Key::Down | Key::Enter => self.row = (self.row + 1).min(last),
            Key::Char('k') | Key::Up => self.row = self.row.saturating_sub(1),
            Key::Char(' ') | Key::PageDown => self.row = (self.row + page).min(last),
            Key::Char('b') | Key::PageUp => self.row = self.row.saturating_sub(page),
            Key::Char('g') | Key::Home => {
                self.row = 0;
                self.left = 0;
            }
            Key::Char('G') | Key::End => {
                self.row = last;
                self.left = 0;
            }
            Key::Char('h') | Key::Left => self.left = self.left.saturating_sub(8),
            Key::Char('l') | Key::Right => self.left = (self.left + 8).min(self.text.len() * 4),
            Key::Char('0') => self.left = 0,
            Key::Char('/') => self.draft = Some(String::new()),
            Key::Char('n') => self.find(false, false),
            Key::Char('N') => self.find(true, false),
            Key::Escape => {
                self.query.clear();
                self.missing = false;
                self.left = 0;
            }
            _ => {}
        }
        true
    }
}

#[cfg(test)]
mod tests;
