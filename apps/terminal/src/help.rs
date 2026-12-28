mod keys;

use crate::{
    display::{crop, write_title},
    input::Key,
};
pub use keys::Topic;
use std::fmt::Write;
use unicode_width::UnicodeWidthStr;

#[derive(Default)]
pub struct Help {
    pub open: bool,
    top: usize,
    last: usize,
}

impl Help {
    pub fn handle(&mut self, key: &Key, page: usize) -> bool {
        match key {
            Key::Char('?') => {
                self.open = !self.open;
                self.top = 0;
            }
            _ if !self.open => return false,
            Key::Quit | Key::Char('q' | 'Q') => {
                self.open = false;
                return false;
            }
            Key::Escape => self.open = false,
            Key::Down | Key::Char('j') => self.top = (self.top + 1).min(self.last),
            Key::Up | Key::Char('k') => self.top = self.top.saturating_sub(1),
            Key::PageDown | Key::Char(' ') => {
                self.top = self.top.saturating_add(page).min(self.last)
            }
            Key::PageUp | Key::Char('b') => self.top = self.top.saturating_sub(page),
            Key::Home | Key::Char('g') => self.top = 0,
            Key::End | Key::Char('G') => self.top = self.last,
            _ => {}
        }
        true
    }

    pub fn frame(&mut self, topic: Topic, width: usize, height: usize, color: bool) -> String {
        let (title, lines) = topic.lines();
        let mut out = String::from("\x1b[H\x1b[2J");
        let first = 1 + usize::from(height >= 3);
        if height >= 3 {
            write_title(&mut out, title, width, color);
        }
        let rows = height.saturating_sub(2).max(1);
        let mut body = Vec::new();
        for (key, label) in lines {
            let line = if key.is_empty() {
                label.to_owned()
            } else if width >= 48 {
                format!("{key:15}  {label}")
            } else {
                format!("{key}  {label}")
            };
            let mut remaining = line.as_str();
            while remaining.width() > width && width > 0 {
                let part = crop(remaining, 0, width);
                let end = part.rfind(' ').unwrap_or(part.len());
                body.push((key.is_empty(), part[..end].trim_end().to_owned()));
                remaining = remaining[end..].trim_start();
            }
            body.push((key.is_empty(), remaining.to_owned()));
        }
        self.last = body.len().saturating_sub(rows);
        self.top = self.top.min(self.last);
        for (i, (heading, line)) in body.iter().skip(self.top).take(rows).enumerate() {
            let style = if *heading { "\x1b[1m" } else { "" };
            write!(out, "\x1b[{};1H{style}{line}\x1b[0m", first + i).unwrap();
        }
        if height >= 2 {
            let hint = format!(
                "Esc/? back   ↑↓ scroll   {}/{}",
                self.top + 1,
                self.last + 1
            );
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
