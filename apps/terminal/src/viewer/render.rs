use super::Viewer;
use crate::display::{crop, escape};
use std::fmt::Write;
use unicode_width::UnicodeWidthStr;

impl Viewer<'_> {
    fn status(&self, width: usize) -> String {
        if let Some(prompt) = &self.line_prompt {
            return prompt.status(self.starts.len(), width);
        }
        if let Some(draft) = &self.draft {
            return format!("/{draft}▏");
        }
        let exit = if self.from_folder {
            "q folder   Q quit"
        } else {
            "q quit"
        };
        let detail = if let Some(notice) = self.notice {
            notice.into()
        } else if self.missing {
            format!("No match for /{}", self.query)
        } else if !self.query.is_empty() {
            format!("/{}   n next   N previous   Esc clear", self.query)
        } else if self.reading.is_some() {
            format!(
                "{exit}  : line  u back  / find  c callers  f fold/unfold  1–4 view  [ ] jump  d def"
            )
        } else {
            format!(
                "{exit}   : line   u back   / search   hjkl scroll   g/G first/last   Space/b page"
            )
        };
        format!(" {}/{}   {detail}", self.row + 1, self.starts.len())
    }

    pub fn frame(&mut self, path: &str, width: usize, height: usize) -> String {
        if let Some(callers) = &self.callers {
            return callers.frame(self, width, height);
        }
        let rows = height.saturating_sub(2).max(1);
        let selected = self.position();
        let count = self.visible_count();
        let reading = self.reading.as_ref();
        self.top = self
            .top
            .min(selected)
            .max((selected + 1).saturating_sub(rows))
            .min(count.saturating_sub(rows));
        let mut out = String::from("\x1b[H\x1b[2J");
        if height >= 3 {
            let level = reading.map_or("Source", |r| r.label());
            let title = format!(" Glimpse   {level}   {path}   [read only]");
            write!(out, "\x1b[1;36m{}\x1b[0m", crop(&title, 0, width)).unwrap();
        }
        let digits = self.starts.len().to_string().len();
        let gutter = if width > digits + 3 { digits + 3 } else { 0 };
        let columns = width - gutter;
        if let Some((start, length)) = self.hit {
            let spare = columns.saturating_sub(length);
            self.left = if start <= spare {
                0
            } else {
                start.saturating_sub(spare.min(8))
            };
        }
        let source_rows = if height == 1 && self.line_prompt.is_some() {
            0
        } else {
            rows
        };
        for (i, index) in (self.top..count).take(source_rows).enumerate() {
            let y = i + 1 + usize::from(height >= 3);
            let projected = reading.and_then(|r| r.rows.get(index));
            let row = projected.map_or(index, |r| r.source);
            let line = projected
                .and_then(|r| r.title.as_deref())
                .unwrap_or_else(|| self.line(row));
            let color = if index == selected {
                "\x1b[7m"
            } else if !self.query.is_empty() && line.contains(&self.query) {
                "\x1b[33m"
            } else {
                ""
            };
            write!(out, "\x1b[{y};1H{color}").unwrap();
            if gutter > 0 {
                write!(out, " {:>digits$} │", row + 1).unwrap();
            }
            let mut visible = crop(line, self.left, columns);
            if let Some(r) = reading.filter(|r| r.level == 3) {
                let next = r
                    .rows
                    .get(index + 1)
                    .map_or(self.starts.len(), |next| next.source);
                if next > row + 1 && projected.is_some_and(|item| item.title.is_none()) {
                    let gap = format!("  … L{}–{}", row + 2, next);
                    visible.push_str(&crop(&gap, 0, columns.saturating_sub(visible.width())));
                }
            }
            out.push_str(&visible);
            out.push_str("\x1b[0m");
        }
        if height >= 2 || self.line_prompt.is_some() {
            let status = self.status(width);
            let skip = if self.draft.is_some() {
                escape(&status).width().saturating_sub(width)
            } else {
                0
            };
            write!(
                out,
                "\x1b[{height};1H\x1b[7m{}\x1b[0m",
                crop(&status, skip, width)
            )
            .unwrap();
        }
        out
    }
}
