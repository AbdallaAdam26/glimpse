use super::Guide;
use crate::display::{color_enabled, crop, write_title};
use std::fmt::Write;
use unicode_width::UnicodeWidthStr;

impl Guide {
    pub fn frame(&self, width: usize, height: usize, notice: Option<&str>) -> String {
        let mut out = String::from("\x1b[H\x1b[2J");
        let flag = if !self.partial {
            ""
        } else if width < 20 {
            "!"
        } else {
            "Partial · "
        };
        if height >= 3 {
            write_title(
                &mut out,
                &format!("{flag}Reading guide"),
                width,
                color_enabled(),
            );
        }
        let mut y = 1 + usize::from(height >= 3);
        let mut rows = height.saturating_sub(y).max(1);
        if let Some(text) = &self.description
            && rows > self.steps.len()
        {
            let intro = format!("README · {text}");
            let line = if intro.width() > width {
                format!("{}…", crop(&intro, 0, width.saturating_sub(1)))
            } else {
                intro
            };
            write!(out, "\x1b[{y};1H{}", crop(&line, 0, width)).unwrap();
            y += 1;
            rows -= 1;
        }
        let top = (self.selected + 1).saturating_sub(rows);
        if self.steps.is_empty() {
            let empty = if height == 1 && self.partial {
                "!No suggested files"
            } else {
                "No suggested files"
            };
            write!(out, "\x1b[{y};1H{}", crop(empty, 0, width)).unwrap();
        }
        for (i, step) in self.steps.iter().enumerate().skip(top).take(rows) {
            let path = self.scan.path(step.file);
            let label = if path.width() > width {
                crop(path, path.width().saturating_sub(width), width)
            } else {
                format!("{path}  · {}", step.reason)
            };
            let label = if height == 1 && self.partial {
                format!("!{label}")
            } else {
                label
            };
            let style = if i == self.selected { "\x1b[7m" } else { "" };
            write!(out, "\x1b[{y};1H{style}{}\x1b[0m", crop(&label, 0, width)).unwrap();
            y += 1;
        }
        if height >= 2 || notice.is_some() {
            let count = self.steps.len();
            let hint = if count == 0 {
                " Esc back   ? help".to_owned()
            } else {
                format!(
                    " {}/{count}   Enter open   Esc back   ↑↓ select   ? help",
                    (self.selected + 1).min(count)
                )
            };
            let prefix = if height < 3 { flag } else { "" };
            let line = format!("{prefix}{}", notice.unwrap_or(&hint));
            write!(
                out,
                "\x1b[{height};1H\x1b[7m{}\x1b[0m",
                crop(&line, 0, width)
            )
            .unwrap();
        }
        out
    }
}
