use super::{Viewer, navigation::Back};
use crate::{display::crop, input::Key, language::Call};
use std::fmt::Write;

struct Site<'a> {
    caller: &'a str,
    call: Call<'a>,
}

pub(super) struct Callers<'a> {
    sites: Vec<Site<'a>>,
    selected: usize,
}

impl Viewer<'_> {
    pub(super) fn show_callers(&mut self) {
        let position = self.position();
        let Some(reading) = &mut self.reading else {
            return;
        };
        let row = reading.rows.get(position).map_or(self.row, |r| r.source);
        let Some(target) = reading.owner(row) else {
            reading.notice = Some("No function on this line");
            return;
        };
        let symbols = &reading.index.symbols;
        let sites: Vec<_> = reading
            .index
            .calls
            .iter()
            .filter(|call| call.target == Some(target + 1))
            .filter_map(|call| {
                let index = symbols
                    .binary_search_by_key(&call.caller?, |s| s.line)
                    .ok()?;
                Some(Site {
                    caller: symbols[index].name,
                    call: *call,
                })
            })
            .collect();
        if sites.is_empty() {
            reading.notice = Some("No resolved local callers");
        } else {
            self.callers = Some(Callers { sites, selected: 0 });
        }
    }

    pub(super) fn handle_callers(&mut self, key: Key, page: usize) -> bool {
        let Some(mut list) = self.callers.take() else {
            return true;
        };
        let last = list.sites.len() - 1;
        let selected = &mut list.selected;
        match key {
            Key::Escape | Key::Char('q' | 'c') => return true,
            Key::Char('Q') => return false,
            Key::Down | Key::Char('j') => *selected = (*selected + 1).min(last),
            Key::Up | Key::Char('k') => *selected = selected.saturating_sub(1),
            Key::PageDown | Key::Char(' ') => *selected = (*selected + page).min(last),
            Key::PageUp | Key::Char('b') => *selected = selected.saturating_sub(page),
            Key::Home | Key::Char('g') => *selected = 0,
            Key::End | Key::Char('G') => *selected = last,
            Key::Enter => {
                let position = self.position();
                let offset = position.saturating_sub(self.top);
                if let Some(reading) = &mut self.reading {
                    let row = reading.rows.get(position);
                    reading.remember(Back::Origin {
                        row: row.map_or(self.row, |r| r.source),
                        raw: row.is_none_or(|r| r.title.is_none()),
                        offset,
                        left: self.left,
                        hit: self.hit,
                    });
                    let call = list.sites[*selected].call;
                    self.reveal(call.line - 1, call.column, call.name.len());
                    self.top = self.position().saturating_sub(offset);
                }
                return true;
            }
            _ => {}
        }
        self.callers = Some(list);
        true
    }
}

impl Callers<'_> {
    pub fn frame(&self, viewer: &Viewer<'_>, width: usize, height: usize) -> String {
        let mut out = String::from("\x1b[H\x1b[2J");
        let rows = height.saturating_sub(2).max(1);
        let top = self
            .selected
            .saturating_sub(rows / 2)
            .min(self.sites.len().saturating_sub(rows));
        if height >= 3 {
            let title = format!(" Callers of {}", self.sites[0].call.name);
            write!(out, "\x1b[1;36m{}\x1b[0m", crop(&title, 0, width)).unwrap();
        }
        for (i, site) in self.sites.iter().skip(top).take(rows).enumerate() {
            let y = i + 1 + usize::from(height >= 3);
            let source = viewer.line(site.call.line - 1);
            let column = source[..site.call.column].chars().count() + 1;
            let label = format!(
                " L{}:{column}  {}  │ {}",
                site.call.line,
                site.caller,
                source.trim_start()
            );
            let color = if top + i == self.selected {
                "\x1b[7m"
            } else {
                ""
            };
            write!(out, "\x1b[{y};1H{color}{}\x1b[0m", crop(&label, 0, width)).unwrap();
        }
        if height >= 2 {
            let hint = format!(
                " {}/{}   Enter jump   Esc cancel   ↑↓ or j/k move",
                self.selected + 1,
                self.sites.len()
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
