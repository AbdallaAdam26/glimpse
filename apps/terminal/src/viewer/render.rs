use super::Viewer;
use crate::display::{crop, crop_styled, escape};
use crate::language::{Span, Tone};
use std::fmt::Write;
use unicode_width::UnicodeWidthStr;

impl Viewer<'_> {
    fn status(&self, width: usize, height: usize) -> String {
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
        let detail = if let Some(notice) = &self.notice {
            if width < 32 || height == 1 {
                return notice.clone();
            }
            notice.clone()
        } else if self.missing {
            format!("No match for /{}", self.query)
        } else if self.isolation.is_some() {
            if self.query.is_empty() {
                format!("z/Esc back   / find   ? help   {exit}")
            } else {
                format!("/{}   n next   N previous   z/Esc back", self.query)
            }
        } else if !self.query.is_empty() {
            format!("/{}   n next   N previous   Esc clear", self.query)
        } else if self.reading.is_some() {
            format!(
                "? help  {exit}  r reload  : line  u back  / find  @ symbols  z isolate  i context  c callers  t paths  f fold/unfold  s insights  1–4 view"
            )
        } else {
            format!(
                "? help   {exit}   r reload   : line   u back   / search   hjkl scroll   g/G first/last   Space/b page"
            )
        };
        format!(" {}/{}   {detail}", self.row + 1, self.starts.len())
    }

    pub fn frame(&mut self, path: &str, width: usize, height: usize) -> String {
        if let Some(palette) = &self.palette {
            return palette.render(width, height, self.color);
        }
        if self.help.open {
            use crate::help::Topic;
            let topic = match &self.callers {
                Some(list) if list.kind == super::callers::Kind::Insights => Topic::Insights,
                Some(list) if list.kind == super::callers::Kind::Paths => Topic::Paths,
                Some(list) => Topic::Calls {
                    context: list.kind == super::callers::Kind::Context,
                },
                None if self.isolation.is_some() => Topic::Isolation {
                    nested: self.from_folder,
                },
                None => Topic::Reader {
                    indexed: self.reading.is_some(),
                    nested: self.from_folder,
                },
            };
            return self.help.frame(topic, width, height, self.color);
        }
        if let Some(picker) = &self.picker {
            return picker.frame(width, height, self.color, "@", "jump", |line, name| {
                format!("L{line}  {name}")
            });
        }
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
            let title = if let Some(block) = &self.isolation {
                format!(
                    " Isolated L{}–{}   {}",
                    block.range.start + 1,
                    block.range.end,
                    block.name
                )
            } else if let Some(r) = reading.filter(|r| r.level == 3) {
                format!(
                    " Glimpse   {level} ({}, -/+)   {path}   [read only]   Ctrl+K commands",
                    r.preview_lines
                )
            } else {
                format!(" Glimpse   {level}   {path}   [read only]   Ctrl+K commands")
            };
            crate::display::write_title(&mut out, &title, width, self.color);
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
        let single_status = height == 1
            && (self.line_prompt.is_some()
                || self.notice.is_some()
                || self.draft.is_some()
                || self.missing);
        let source_rows = if single_status { 0 } else { rows };
        for (i, index) in (self.top..count).take(source_rows).enumerate() {
            let y = i + 1 + usize::from(height >= 3);
            let projected = reading.and_then(|r| r.rows.get(index));
            let row = projected.map_or(self.source_range().start + index, |r| r.source);
            let line = projected
                .and_then(|r| r.title.as_deref())
                .unwrap_or_else(|| self.line(row));
            let color = if index == selected {
                "\x1b[7m"
            } else if !self.query.is_empty() && self.match_column(row, line).is_some() {
                if self.color { "\x1b[33m" } else { "\x1b[4m" }
            } else {
                ""
            };
            write!(out, "\x1b[{y};1H{color}").unwrap();
            if gutter > 0 {
                write!(out, " {:>digits$} │", row + 1).unwrap();
            }
            let source = color.is_empty() && projected.is_none_or(|r| r.title.is_none());
            let offset = self.line_start(row);
            let spans = if source { self.spans.as_slice() } else { &[] };
            let (mut visible, used) = crop_styled(line, self.left, columns, syntax(spans, offset));
            if let Some(r) = reading.filter(|r| r.level == 3) {
                let next = r
                    .rows
                    .get(index + 1)
                    .map_or(self.starts.len(), |next| next.source);
                if next > row + 1 && projected.is_some_and(|item| item.title.is_none()) {
                    let gap = format!("  … L{}–{}", row + 2, next);
                    visible.push_str(&crop(&gap, 0, columns.saturating_sub(used)));
                }
            }
            out.push_str(&visible);
            out.push_str("\x1b[0m");
        }
        if height >= 2 || single_status {
            let status = self.status(width, height);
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

fn syntax(spans: &[Span], offset: usize) -> impl FnMut(usize) -> &'static str {
    let mut next = spans.partition_point(|span| span.end <= offset);
    move |byte| {
        let pos = offset + byte;
        while spans.get(next).is_some_and(|s| s.end <= pos) {
            next += 1;
        }
        match spans.get(next).filter(|s| s.start <= pos).map(|s| s.tone) {
            Some(Tone::Keyword) => "\x1b[35m",
            Some(Tone::Literal) => "\x1b[32m",
            Some(Tone::Comment) => "\x1b[90m",
            Some(Tone::Type) => "\x1b[36m",
            None => "",
        }
    }
}
