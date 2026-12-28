use super::Viewer;
use crate::display::{crop, escape};
use std::fmt::Write;
use unicode_width::UnicodeWidthStr;

impl Viewer<'_> {
    fn status(&self) -> String {
        if let Some(draft) = &self.draft {
            return format!("/{draft}▏");
        }
        let detail = if self.missing {
            format!("No match for /{}", self.query)
        } else if !self.query.is_empty() {
            format!("/{}   n next   N previous   Esc clear", self.query)
        } else {
            "q quit   / search   hjkl scroll   g/G first/last   Space/b page".into()
        };
        format!(" {}/{}   {detail}", self.row + 1, self.starts.len())
    }

    pub fn frame(&mut self, path: &str, width: usize, height: usize) -> String {
        let rows = height.saturating_sub(2).max(1);
        self.top = self
            .top
            .min(self.row)
            .max((self.row + 1).saturating_sub(rows))
            .min(self.starts.len().saturating_sub(rows));
        let mut out = String::from("\x1b[H\x1b[2J");
        if height >= 3 {
            let title = format!(" Glimpse   {path}   [read only]");
            write!(out, "\x1b[1;36m{}\x1b[0m", crop(&title, 0, width)).unwrap();
        }
        let digits = self.starts.len().to_string().len();
        let gutter = if width > digits + 3 { digits + 3 } else { 0 };
        let columns = width - gutter;
        if let Some(start) = self.hit {
            let spare = columns.saturating_sub(escape(&self.query).width());
            self.left = if start <= spare {
                0
            } else {
                start.saturating_sub(spare.min(8))
            };
        }
        for (i, row) in (self.top..self.starts.len()).take(rows).enumerate() {
            let y = i + 1 + usize::from(height >= 3);
            let line = self.line(row);
            let color = if row == self.row {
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
            out.push_str(&crop(line, self.left, columns));
            out.push_str("\x1b[0m");
        }
        if height >= 2 {
            let status = self.status();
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
