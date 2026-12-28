use super::Viewer;
use crate::{
    display::{crop, escape, write_title},
    input::Key,
    language::Symbol,
};
use std::fmt::Write;
use unicode_segmentation::UnicodeSegmentation;
use unicode_width::UnicodeWidthStr;

#[derive(Default)]
pub(super) struct Picker<'a> {
    filter: String,
    matches: Vec<(usize, &'a str)>,
    selected: usize,
}

impl<'a> Viewer<'a> {
    pub(super) fn show_picker(&mut self) {
        let Some(reading) = &self.reading else {
            self.notice = Some("No symbols in this file".into());
            return;
        };
        let mut picker = Picker::default();
        picker.refresh(&reading.index.symbols);
        self.picker = Some(picker);
    }

    pub(super) fn handle_picker(&mut self, key: Key, page: usize) {
        let (Some(picker), Some(reading)) = (&mut self.picker, &self.reading) else {
            return;
        };
        let last = picker.matches.len().saturating_sub(1);
        match key {
            Key::Escape => self.picker = None,
            Key::Enter => {
                if let Some(&(line, _)) = picker.matches.get(picker.selected) {
                    self.picker = None;
                    self.jump(line - 1, 0, 0);
                }
            }
            Key::Down => picker.selected = (picker.selected + 1).min(last),
            Key::Up => picker.selected = picker.selected.saturating_sub(1),
            Key::PageDown => picker.selected = picker.selected.saturating_add(page).min(last),
            Key::PageUp => picker.selected = picker.selected.saturating_sub(page),
            Key::Home => picker.selected = 0,
            Key::End => picker.selected = last,
            Key::Backspace => {
                if let Some((i, _)) = picker.filter.grapheme_indices(true).next_back() {
                    picker.filter.truncate(i);
                    picker.refresh(&reading.index.symbols);
                }
            }
            Key::Char(c) if !c.is_control() && picker.filter.len() + c.len_utf8() <= 256 => {
                picker.filter.push(c);
                picker.refresh(&reading.index.symbols);
            }
            _ => {}
        }
    }
}

impl<'a> Picker<'a> {
    fn refresh(&mut self, symbols: &[Symbol<'a>]) {
        let needle = self.filter.to_lowercase();
        self.selected = 0;
        self.matches.clear();
        self.matches.extend(
            symbols
                .iter()
                .filter(|s| needle.is_empty() || s.name.to_lowercase().contains(&needle))
                .map(|s| (s.line, s.name)),
        );
    }

    pub fn frame(&self, width: usize, height: usize, color: bool) -> String {
        let mut out = String::from("\x1b[H\x1b[2J");
        let prompt = format!("@{}▏", self.filter);
        let left = escape(&prompt).width().saturating_sub(width);
        write_title(&mut out, &crop(&prompt, left, width), width, color);
        let rows = height.saturating_sub(1 + usize::from(height >= 3));
        let top = self
            .selected
            .saturating_sub(rows / 2)
            .min(self.matches.len().saturating_sub(rows));
        for (i, (line, name)) in self.matches.iter().skip(top).take(rows).enumerate() {
            let label = format!("L{line}  {name}");
            let focus = if top + i == self.selected {
                "\x1b[7m"
            } else {
                ""
            };
            write!(
                out,
                "\x1b[{};1H{focus}{}\x1b[0m",
                i + 2,
                crop(&label, 0, width)
            )
            .unwrap();
        }
        if rows > 0 && self.matches.is_empty() {
            write!(out, "\x1b[2;1H{}", crop("No matches", 0, width)).unwrap();
        }
        if height >= 3 {
            let count = self.matches.len();
            let position = (self.selected + 1).min(count);
            let hint = format!("{position}/{count}   ↑↓ select   Enter jump   Esc cancel");
            write!(
                out,
                "\x1b[{height};1H\x1b[7m{}\x1b[0m",
                crop(&hint, 0, width)
            )
            .unwrap();
        }
        out
    }
}
