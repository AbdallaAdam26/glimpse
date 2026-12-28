use super::{Viewer, escape};
use unicode_width::UnicodeWidthStr;

impl Viewer<'_> {
    pub(super) fn position(&self) -> usize {
        self.reading.as_ref().map_or_else(
            || self.row - self.source_range().start,
            |reading| reading.position(self.row),
        )
    }

    pub(super) fn visible_count(&self) -> usize {
        self.reading
            .as_ref()
            .filter(|r| !r.rows.is_empty())
            .map_or_else(|| self.source_range().len(), |r| r.rows.len())
    }

    pub(super) fn move_to(&mut self, index: usize) {
        let index = index.min(self.visible_count() - 1);
        self.row = self
            .reading
            .as_ref()
            .and_then(|r| r.rows.get(index))
            .map_or_else(|| self.source_range().start + index, |row| row.source);
    }

    pub(super) fn hit_at(&self, row: usize, column: usize, bytes: usize) -> Option<(usize, usize)> {
        let line = self.line(row);
        line.get(column..column + bytes)
            .map(|found| (escape(&line[..column]).width(), escape(found).width()))
    }

    pub(super) fn reveal(&mut self, row: usize, column: usize, bytes: usize) {
        self.row = row;
        self.hit = self.hit_at(row, column, bytes);
        if let Some(reading) = &mut self.reading {
            reading.unfold_destination(row);
            reading.project(self.starts.len(), Some(row));
        }
    }

    pub fn preview_lines(&self) -> Option<usize> {
        self.reading.as_ref().map(|r| r.preview_lines)
    }

    pub(super) fn adjust_preview(&mut self, key: char) {
        let offset = self.position().saturating_sub(self.top);
        let Some(reading) = self.reading.as_mut().filter(|r| r.level == 3) else {
            return;
        };
        let limit = if key == '-' {
            reading.preview_lines.saturating_sub(1).max(1)
        } else {
            (reading.preview_lines + 1).min(crate::language::MAX_PREVIEW_LINES)
        };
        if limit != reading.preview_lines {
            reading.preview_lines = limit;
            reading.change_level(3, self.starts.len(), self.row, self.hit.is_some());
            self.top = self.position().saturating_sub(offset);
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
                    self.notice = Some("No function on this line".into());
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
                    self.notice = Some("No more symbols".into());
                    return;
                };
                self.row = next.line - 1;
                reading.unfold_destination(self.row);
                reading.project(count, None);
            }
            'd' => {
                let Some((call, target)) = reading.definition(selected) else {
                    self.notice = Some("No unique local call here".into());
                    return;
                };
                self.row = target - 1;
                reading.unfold_destination(self.row);
                reading.project(count, None);
                self.remember_call(call, offset);
            }
            _ => return,
        }
        self.left = 0;
        self.top = self.position().saturating_sub(offset);
    }
}
