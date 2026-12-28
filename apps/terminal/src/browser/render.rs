use super::{Browser, filter::Mode};
use crate::display::{crop, escape};
use std::fmt::Write;
use unicode_width::UnicodeWidthStr;

impl Browser {
    pub fn frame(&mut self, width: usize, height: usize) -> String {
        if let Some(palette) = &self.palette {
            return palette.render(width, height, crate::display::color_enabled());
        }
        if self.help.open {
            use crate::help::Topic;
            let topic = if self.guide.is_some() {
                Topic::Guide
            } else if self.pins.visible {
                Topic::Pins
            } else {
                Topic::Folder
            };
            return self
                .help
                .frame(topic, width, height, crate::display::color_enabled());
        }
        if let Some(guide) = &self.guide {
            return guide.frame(width, height, self.notice.as_deref());
        }
        let title_info = self.filter.as_ref().and_then(|f| f.title());
        let pending = self.filter.as_ref().is_some_and(|f| f.pending());
        let flag = if height < 3 && matches!(title_info, Some((_, true))) {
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
            let mut title = if let Some((name, limited)) = title_info {
                if limited {
                    format!(" Partial · {name}")
                } else {
                    format!(" {name}")
                }
            } else if pins {
                format!(" Glimpse   Pinned files   {}", self.label)
            } else {
                format!(" Glimpse   Folder   {}", self.label)
            };
            if !pins && title_info.is_none() {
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
        let mode = self.filter.as_ref().map(|f| &f.mode);
        let first = 1 + usize::from(height >= 3);
        if count == 0 {
            write!(
                out,
                "\x1b[{first};1H{}",
                crop(
                    if pending {
                        " Type a literal · Enter search"
                    } else if self.filter.is_some() {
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
            let line = if let Some(Mode::Find(_, Some(results))) = mode {
                results.line(index, width)
            } else if let Some(Mode::Quick(scan)) = mode {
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
            let left = if matches!(mode, Some(Mode::Quick(_))) {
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
            let limit = if title_info.is_none() && !pins && self.page.listing.truncated {
                " truncated"
            } else {
                ""
            };
            let counter = format!("{}/{count}{limit}", (selected + 1).min(count));
            let status = if let Some(message) = &self.notice {
                format!(" {message}")
            } else if let Some(filter) = &self.filter {
                if pending {
                    format!("{}   Enter search   Esc cancel", filter.prompt(width))
                } else {
                    format!(
                        "{flag}{} {counter}   ↑↓ select   Enter open   Esc cancel",
                        filter.prompt(width.saturating_sub(flag.len()))
                    )
                }
            } else if width < 36 {
                format!(" ? help   {counter}   Enter open")
            } else if pins {
                format!(
                    " {counter}   Enter open   ? help   Ctrl+K   / filter   p unpin   P/Esc back   Q quit"
                )
            } else {
                format!(
                    " {counter}   Enter open  i guide  ? help  Ctrl+K Ctrl+P Ctrl+F Ctrl+T  / filter  p pin/unpin   P pins   h parent   r refresh   q quit"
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
