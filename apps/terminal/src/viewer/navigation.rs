use super::{Viewer, escape};
use crate::language::Call;
use unicode_width::UnicodeWidthStr;

pub(super) enum Back<'a> {
    Call(Call<'a>),
    Origin {
        row: usize,
        raw: bool,
        offset: usize,
        left: usize,
        hit: Option<(usize, usize)>,
    },
}

impl Viewer<'_> {
    pub(super) fn position(&self) -> usize {
        self.reading
            .as_ref()
            .map_or(self.row, |reading| reading.position(self.row))
    }

    pub(super) fn visible_count(&self) -> usize {
        self.reading
            .as_ref()
            .filter(|r| !r.rows.is_empty())
            .map_or(self.starts.len(), |r| r.rows.len())
    }

    pub(super) fn move_to(&mut self, index: usize) {
        let index = index.min(self.visible_count() - 1);
        self.row = self
            .reading
            .as_ref()
            .and_then(|r| r.rows.get(index))
            .map_or(index, |row| row.source);
    }

    pub(super) fn reveal(&mut self, row: usize, column: usize, bytes: usize) {
        self.row = row;
        let line = self.line(row);
        self.hit = line
            .get(column..column + bytes)
            .map(|found| (escape(&line[..column]).width(), escape(found).width()));
        if let Some(reading) = &mut self.reading {
            reading.unfold_destination(row);
            reading.project(self.starts.len(), Some(row));
        }
    }

    pub(super) fn navigate(&mut self, key: char) {
        let position = self.position();
        let offset = position.saturating_sub(self.top);
        let Some(reading) = &mut self.reading else {
            return;
        };
        let count = self.starts.len();
        let selected = reading
            .rows
            .get(position)
            .map_or(self.row, |row| row.source);
        match key {
            '1'..='4' => {
                reading.change_level(key as u8 - b'0', count, self.row, self.hit.is_some());
            }
            'f' => {
                let Some(start) = reading.toggle(selected) else {
                    reading.notice = Some("No function on this line");
                    return;
                };
                self.row = start;
                reading.project(count, None);
            }
            '[' | ']' => {
                let symbols = &reading.index.symbols;
                let next = if key == ']' {
                    symbols.iter().find(|s| s.line > selected + 1)
                } else {
                    symbols.iter().rev().find(|s| s.end_line <= selected)
                };
                let Some(next) = next else {
                    reading.notice = Some("No more symbols");
                    return;
                };
                self.row = next.line - 1;
                reading.unfold_destination(self.row);
                reading.project(count, None);
            }
            'd' => {
                let Some((call, target)) = reading.definition(selected) else {
                    reading.notice = Some("No unique local call here");
                    return;
                };
                reading.remember(Back::Call(call));
                self.row = target - 1;
                reading.unfold_destination(self.row);
                reading.project(count, None);
            }
            'u' => match reading.back.pop_back() {
                None => {
                    reading.notice = Some("No earlier call");
                    return;
                }
                Some(Back::Call(call)) => self.reveal(call.line - 1, call.column, call.name.len()),
                Some(Back::Origin {
                    row,
                    raw,
                    offset,
                    left,
                    hit,
                }) => {
                    if raw {
                        reading.unfold_destination(row);
                    }
                    reading.project(count, raw.then_some(row));
                    self.row = row;
                    self.top = self.position().saturating_sub(offset);
                    self.left = left;
                    self.hit = hit;
                    return;
                }
            },
            _ => return,
        }
        self.left = 0;
        self.top = self.position().saturating_sub(offset);
    }
}
