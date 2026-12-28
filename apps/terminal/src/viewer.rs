mod callers;
mod commands;
mod folds;
mod history;
mod isolation;
mod line_prompt;
mod navigation;
mod picker;
mod reading;
mod reload;
mod render;
use reading::Reading;
pub use reload::Place;
use std::collections::VecDeque;

use crate::{display::escape, input::Key};
use unicode_segmentation::UnicodeSegmentation;

pub struct Viewer<'a> {
    text: &'a str,
    color: bool,
    spans: Vec<crate::language::Span>,
    pub from_folder: bool,
    reading: Option<Reading<'a>>,
    isolation: Option<Box<isolation::Isolation<'a>>>,
    callers: Option<callers::Callers<'a>>,
    picker: Option<picker::Picker<'a>>,
    starts: Vec<u32>,
    row: usize,
    top: usize,
    left: usize,
    hit: Option<(usize, usize)>,
    query: String,
    draft: Option<String>,
    line_prompt: Option<line_prompt::LinePrompt>,
    back: VecDeque<history::Position>,
    forward: VecDeque<history::Position>,
    palette: Option<crate::palette::Palette>,
    help: crate::help::Help,
    notice: Option<String>,
    missing: bool,
}

impl<'a> Viewer<'a> {
    pub fn new(path: &str, text: &'a str, color: bool, preview_lines: usize) -> Self {
        let mut starts = vec![0];
        for (i, _) in text.match_indices('\n') {
            if i + 1 < text.len() {
                starts.push((i + 1) as u32);
            }
        }
        let analysis = crate::language::analyze(path, text, color).unwrap_or_default();
        Self {
            color,
            spans: analysis.spans,
            reading: analysis
                .structure
                .map(|index| Reading::new(index, starts.len(), preview_lines)),
            isolation: None,
            callers: None,
            picker: None,
            text,
            from_folder: false,
            starts,
            row: 0,
            top: 0,
            left: 0,
            hit: None,
            query: String::new(),
            draft: None,
            line_prompt: None,
            back: VecDeque::new(),
            forward: VecDeque::new(),
            palette: None,
            help: Default::default(),
            notice: None,
            missing: false,
        }
    }

    fn line_start(&self, row: usize) -> usize {
        let start = self.starts[row] as usize;
        self.isolation.as_ref().map_or(start, |block| {
            start.max(block.bytes.start - block.indentation)
        })
    }

    fn match_column(&self, row: usize, line: &str) -> Option<usize> {
        let skip = self
            .isolation
            .as_ref()
            .filter(|block| row == block.range.start)
            .map_or(0, |block| block.indentation);
        line[skip..].find(&self.query).map(|column| column + skip)
    }

    fn line(&self, row: usize) -> &'a str {
        let start = self.line_start(row);
        let end = self
            .starts
            .get(row + 1)
            .map_or(self.text.len(), |n| *n as usize);
        let end = self
            .isolation
            .as_ref()
            .map_or(end, |block| end.min(block.bytes.end));
        let line = &self.text[start..end];
        line.strip_suffix("\r\n")
            .or_else(|| line.strip_suffix('\n'))
            .unwrap_or(line)
    }

    pub fn focus_match(&mut self, (row, column, query): (usize, usize, String)) {
        self.reveal(row, column, query.len());
        self.query = query;
    }

    fn find(&mut self, backwards: bool, include_current: bool) {
        self.hit = None;
        if self.query.is_empty() {
            self.missing = false;
            return;
        }
        let range = self.source_range();
        let count = range.len();
        for step in 0..count {
            let offset = step + usize::from(!include_current);
            let row = range.start
                + (self.row - range.start + if backwards { count - offset } else { offset })
                    % count;
            let line = self.line(row);
            if let Some(pos) = self.match_column(row, line) {
                self.reveal(row, pos, self.query.len());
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
        let key = if self.palette.is_some() {
            let Some(action) = crate::palette::Palette::route(&mut self.palette, key, page) else {
                return true;
            };
            action
        } else if key == Key::Palette {
            if !self.help.open
                && self.picker.is_none()
                && self.draft.is_none()
                && self.line_prompt.is_none()
                && self.callers.is_none()
            {
                self.palette = Some(self.commands());
            }
            return true;
        } else {
            key
        };
        if self.picker.is_some() {
            self.handle_picker(key, page);
            return true;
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
        if self.line_prompt.is_some() {
            self.handle_line_prompt(key);
            return true;
        }
        if self.help.handle(&key, page) {
            return true;
        }
        if self.callers.is_some() {
            return self.handle_callers(key, page);
        }
        if key == Key::Char('z') || (self.isolation.is_some() && key == Key::Escape) {
            self.toggle_isolation();
            return true;
        }
        if matches!(key, Key::Char('u' | 'U') | Key::Backspace) {
            if self.isolation.is_none() {
                self.notice = None;
                self.travel(key == Key::Char('U'));
            }
            return true;
        }
        if self.isolation.is_some() {
            return self.handle_source(key, page);
        }
        let list = match key {
            Key::Char('c') => Some(callers::Kind::Incoming),
            Key::Char('i') => Some(callers::Kind::Context),
            Key::Char('s') => Some(callers::Kind::Insights),
            Key::Char('t') => Some(callers::Kind::Paths),
            _ => None,
        };
        if let Some(kind) = list {
            self.show_callers(kind);
            return true;
        }
        self.notice = None;
        if let Key::Char(key @ ('-' | '+' | '=')) = key {
            self.adjust_preview(key);
            return true;
        }
        if key == Key::Char('@') {
            self.show_picker();
            return true;
        }
        if key == Key::Char(':') {
            self.line_prompt = Some(Default::default());
            return true;
        }
        self.handle_source(key, page)
    }

    fn handle_source(&mut self, key: Key, page: usize) -> bool {
        if !matches!(
            key,
            Key::Ignore | Key::QuickOpen | Key::FindFiles | Key::FindSymbols | Key::Char('1'..='4')
        ) {
            self.hit = None;
        }
        let pos = self.position();
        match key {
            Key::Char('q' | 'Q') => return false,
            Key::Char('j') | Key::Down | Key::Enter => self.move_to(pos + 1),
            Key::Char('k') | Key::Up => self.move_to(pos.saturating_sub(1)),
            Key::Char(' ') | Key::PageDown => self.move_to(pos + page),
            Key::Char('b') | Key::PageUp => self.move_to(pos.saturating_sub(page)),
            Key::Char('g') | Key::Home => {
                self.move_to(0);
                self.left = 0;
            }
            Key::Char('G') | Key::End => {
                self.move_to(self.visible_count() - 1);
                self.left = 0;
            }
            Key::Char('h') | Key::Left => self.left = self.left.saturating_sub(8),
            Key::Char('l') | Key::Right => self.left = (self.left + 8).min(self.text.len() * 4),
            Key::Char(key @ ('1'..='4' | '[' | ']' | 'd' | 'f')) => self.navigate(key),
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
