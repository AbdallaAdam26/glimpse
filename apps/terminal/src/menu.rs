use crate::{
    display::{crop, escape, write_title},
    input::Key,
};
use std::fmt::Write;
use unicode_segmentation::UnicodeSegmentation;
use unicode_width::UnicodeWidthStr;

pub struct Menu<'a, T> {
    items: Vec<(T, &'a str)>,
    filter: String,
    matches: Vec<usize>,
    selected: usize,
}

impl<'a, T: Copy> Menu<'a, T> {
    pub fn new(items: Vec<(T, &'a str)>) -> Self {
        Self {
            matches: (0..items.len()).collect(),
            items,
            filter: String::new(),
            selected: 0,
        }
    }

    fn refresh(&mut self) {
        let needle = self.filter.to_lowercase();
        self.selected = 0;
        self.matches.clear();
        self.matches
            .extend(self.items.iter().enumerate().filter_map(|(i, (_, name))| {
                (needle.is_empty() || name.to_lowercase().contains(&needle)).then_some(i)
            }));
    }

    pub fn route(active: &mut Option<Self>, key: Key, page: usize) -> Option<T> {
        let menu = active.as_mut()?;
        let last = menu.matches.len().saturating_sub(1);
        match key {
            Key::Escape => *active = None,
            Key::Enter => {
                let index = *menu.matches.get(menu.selected)?;
                let value = menu.items[index].0;
                *active = None;
                return Some(value);
            }
            Key::Down => menu.selected = (menu.selected + 1).min(last),
            Key::Up => menu.selected = menu.selected.saturating_sub(1),
            Key::PageDown => menu.selected = menu.selected.saturating_add(page).min(last),
            Key::PageUp => menu.selected = menu.selected.saturating_sub(page),
            Key::Home => menu.selected = 0,
            Key::End => menu.selected = last,
            Key::Backspace => {
                if let Some((i, _)) = menu.filter.grapheme_indices(true).next_back() {
                    menu.filter.truncate(i);
                    menu.refresh();
                }
            }
            Key::Char(c) if !c.is_control() && menu.filter.len() + c.len_utf8() <= 256 => {
                menu.filter.push(c);
                menu.refresh();
            }
            _ => {}
        }
        None
    }

    pub fn frame(
        &self,
        width: usize,
        height: usize,
        color: bool,
        prefix: &str,
        verb: &str,
        label: impl Fn(T, &str) -> String,
    ) -> String {
        let mut out = String::from("\x1b[H\x1b[2J");
        let prompt = format!("{prefix}{}▏", self.filter);
        let left = escape(&prompt).width().saturating_sub(width);
        write_title(&mut out, &crop(&prompt, left, width), width, color);
        let rows = height.saturating_sub(1 + usize::from(height >= 3));
        let top = self
            .selected
            .saturating_sub(rows / 2)
            .min(self.matches.len().saturating_sub(rows));
        for (i, &index) in self.matches.iter().skip(top).take(rows).enumerate() {
            let (value, name) = self.items[index];
            let label = label(value, name);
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
            let hint = format!("{position}/{count}   ↑↓ select   Enter {verb}   Esc cancel");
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
