use super::{Callers, Kind, Viewer};
use crate::display::{crop, write_title};
use std::fmt::Write;

impl Callers<'_> {
    pub fn frame(&self, viewer: &Viewer<'_>, width: usize, height: usize) -> String {
        let mut out = String::from("\x1b[H\x1b[2J");
        let rows = height.saturating_sub(2).max(1);
        let top = self
            .selected
            .saturating_sub(rows / 2)
            .min(self.sites.len().saturating_sub(rows));
        let header = height >= 3 || (self.kind != Kind::Incoming && height == 2);
        if header {
            write_title(&mut out, &self.title, width, viewer.color);
        }
        let first = 1 + usize::from(header);
        if self.sites.is_empty() {
            write!(
                out,
                "\x1b[{first};1H{}",
                crop(
                    if self.kind == Kind::Insights {
                        "No supported source insights"
                    } else if self.kind == Kind::Paths {
                        "No resolved outgoing calls"
                    } else {
                        "No resolved local calls or syntax sites"
                    },
                    0,
                    width
                )
            )
            .unwrap();
        }
        for (i, site) in self.sites.iter().skip(top).take(rows).enumerate() {
            let y = first + i;
            let source = viewer.line(site.line - 1);
            let column = source[..site.column].chars().count() + 1;
            let label = format!(
                "{}L{}:{column}  {}  │ {}",
                site.direction,
                site.line,
                site.name,
                source.trim_start()
            );
            let color = if top + i == self.selected {
                "\x1b[7m"
            } else {
                ""
            };
            write!(out, "\x1b[{y};1H{color}{}\x1b[0m", crop(&label, 0, width)).unwrap();
        }
        if height > first {
            let hint = if self.sites.is_empty() {
                " Esc close   ? help".into()
            } else {
                format!(
                    " {}/{}   Enter jump   Esc cancel   ? help   ↑↓ or j/k move",
                    self.selected + 1,
                    self.sites.len()
                )
            };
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
