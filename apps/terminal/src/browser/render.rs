use super::Browser;
use crate::display::crop;
use std::fmt::Write;

impl Browser {
    pub fn frame(&mut self, width: usize, height: usize) -> String {
        let mut out = String::from("\x1b[H\x1b[2J");
        let rows = height.saturating_sub(2).max(1);
        if height >= 3 {
            let mut title = format!(" Glimpse   Folder   {}", self.label);
            for entry in &self.trail {
                write!(title, "/{}", entry.name).unwrap();
            }
            write!(out, "\x1b[1;36m{}\x1b[0m", crop(&title, 0, width)).unwrap();
        }
        let page = &mut self.page;
        let count = page.listing.entries.len();
        page.top = page
            .top
            .min(page.selected)
            .max((page.selected + 1).saturating_sub(rows))
            .min(count.saturating_sub(rows));
        let first = 1 + usize::from(height >= 3);
        if count == 0 {
            write!(
                out,
                "\x1b[{first};1H{}",
                crop(" No visible entries", 0, width)
            )
            .unwrap();
        }
        for (row, index) in (page.top..count).take(rows).enumerate() {
            let entry = &page.listing.entries[index];
            let suffix = if entry.folder { "/" } else { "" };
            let line = format!(" {}{suffix}", entry.name);
            let color = if index == page.selected {
                "\x1b[7m"
            } else {
                ""
            };
            write!(
                out,
                "\x1b[{};1H{color}{}\x1b[0m",
                first + row,
                crop(&line, 0, width)
            )
            .unwrap();
        }
        if height >= 2 {
            let limit = if page.listing.truncated {
                " truncated"
            } else {
                ""
            };
            let hint = self
                .notice
                .as_deref()
                .unwrap_or("Enter open   h parent   r refresh   q quit");
            let status = format!(
                " {}/{count}{limit}   {hint}",
                (page.selected + 1).min(count)
            );
            write!(
                out,
                "\x1b[{height};1H\x1b[7m{}\x1b[0m",
                crop(&status, 0, width)
            )
            .unwrap();
        }
        out
    }
}
