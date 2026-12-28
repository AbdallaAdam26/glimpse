use super::Browser;
use crate::display::{crop, escape};
use std::fmt::Write;
use unicode_width::UnicodeWidthStr;

impl Browser {
    pub fn frame(&mut self, width: usize, height: usize) -> String {
        if self.help.open {
            use crate::help::Topic;
            let topic = if self.pins.visible {
                Topic::Pins
            } else {
                Topic::Folder
            };
            return self
                .help
                .frame(topic, width, height, crate::display::color_enabled());
        }
        let partial = self
            .filter
            .as_ref()
            .and_then(|f| f.quick.as_ref())
            .map(|q| q.partial);
        let flag = if height < 3 && partial == Some(true) {
            if width >= 12 { "Partial " } else { "!" }
        } else {
            ""
        };
        let mut out = String::from("\x1b[H\x1b[2J");
        if height < 2
            && let Some(filter) = &self.filter
        {
            if let Some(message) = &self.notice {
                out.push_str(&crop(message, 0, width));
            } else {
                out.push_str(&crop(flag, 0, width));
                out.push_str(&filter.prompt(width.saturating_sub(flag.len())));
            }
            return out;
        }
        let rows = height.saturating_sub(2).max(1);
        let pins = self.pins.visible;
        if height >= 3 {
            let mut title = if let Some(limited) = partial {
                if limited {
                    " Partial · Quick Open".into()
                } else {
                    " Quick Open".into()
                }
            } else if pins {
                format!(" Glimpse   Pinned files   {}", self.label)
            } else {
                format!(" Glimpse   Folder   {}", self.label)
            };
            if !pins && partial.is_none() {
                for entry in &self.trail {
                    write!(title, "/{}", entry.name).unwrap();
                }
            }
            crate::display::write_title(&mut out, &title, width, crate::display::color_enabled());
        }
        let (page, count) = self.position();
        page.top = page
            .top
            .min(page.selected)
            .max((page.selected + 1).saturating_sub(rows))
            .min(count.saturating_sub(rows));
        let (top, selected) = (page.top, page.selected);
        let quick = self.filter.as_ref().and_then(|f| f.quick.as_ref());
        let first = 1 + usize::from(height >= 3);
        if count == 0 {
            write!(
                out,
                "\x1b[{first};1H{}",
                crop(
                    if self.filter.is_some() {
                        " No matches"
                    } else if pins {
                        " No pins yet. Use p on a file."
                    } else {
                        " No visible entries"
                    },
                    0,
                    width
                )
            )
            .unwrap();
        }
        for (row, slot) in (top..count).take(rows).enumerate() {
            let index = self.filter.as_ref().map_or(slot, |f| f.matches[slot]);
            let line = if let Some(scan) = quick {
                format!(" {}", scan.path(index))
            } else if pins {
                format!("* {}", self.pins.path(index))
            } else {
                let entry = &self.page.listing.entries[index];
                let suffix = if entry.folder { "/" } else { "" };
                let mark = if self.pins.find(&self.trail, entry).is_some() {
                    "* "
                } else {
                    " "
                };
                format!("{mark}{}{suffix}", entry.name)
            };
            let left = if quick.is_some() {
                escape(&line).width().saturating_sub(width)
            } else {
                0
            };
            let color = if slot == selected { "\x1b[7m" } else { "" };
            write!(
                out,
                "\x1b[{};1H{color}{}\x1b[0m",
                first + row,
                crop(&line, left, width)
            )
            .unwrap();
        }
        if height >= 2 {
            let limit = if quick.is_none() && !pins && self.page.listing.truncated {
                " truncated"
            } else {
                ""
            };
            let counter = format!("{}/{count}{limit}", (selected + 1).min(count));
            let status = if let Some(message) = &self.notice {
                format!(" {message}")
            } else if let Some(filter) = &self.filter {
                format!(
                    "{flag}{} {counter}   ↑↓ select   Enter open   Esc cancel",
                    filter.prompt(width.saturating_sub(flag.len()))
                )
            } else if width < 36 {
                format!(" ? help   {counter}   Enter open")
            } else if pins {
                format!(
                    " {counter}   Enter open   ? help   / filter   p unpin   P/Esc back   Q quit"
                )
            } else {
                format!(
                    " {counter}   Enter open   ? help   Ctrl+P Quick Open   / filter   p pin/unpin   P pins   h parent   r refresh   q quit"
                )
            };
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
