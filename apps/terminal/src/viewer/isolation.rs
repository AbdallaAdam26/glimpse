use super::{Reading, Viewer};
use std::{mem, ops::Range};

pub(super) struct Isolation<'a> {
    pub range: Range<usize>,
    pub bytes: Range<usize>,
    pub indentation: usize,
    pub name: &'a str,
    pub(super) reading: Reading<'a>,
    row: usize,
    top: usize,
    left: usize,
    hit: Option<(usize, usize)>,
    query: String,
    missing: bool,
    notice: Option<String>,
}

impl Viewer<'_> {
    pub(super) fn source_range(&self) -> Range<usize> {
        self.isolation
            .as_ref()
            .map_or(0..self.starts.len(), |block| block.range.clone())
    }

    pub(super) fn toggle_isolation(&mut self) {
        if let Some(saved) = self.isolation.take() {
            self.reading = Some(saved.reading);
            self.row = saved.row;
            self.top = saved.top;
            self.left = saved.left;
            self.hit = saved.hit;
            self.query = saved.query;
            self.missing = saved.missing;
            self.notice = saved.notice;
            return;
        }

        let position = self.position();
        let Some(reading) = self.reading.take() else {
            self.notice = Some("No indexed functions".into());
            return;
        };
        let selected = reading.rows.get(position).map_or(self.row, |r| r.source);
        let Some(symbol) = reading.symbol(selected) else {
            self.reading = Some(reading);
            self.notice = Some("No function on this line".into());
            return;
        };
        let range = symbol.line - 1..symbol.end_line;
        let bytes = symbol.bytes.clone();
        let prefix = &self.text[self.starts[range.start] as usize..bytes.start];
        let indentation = if prefix.bytes().all(|b| matches!(b, b' ' | b'\t')) {
            prefix.len()
        } else {
            0
        };
        let name = symbol.name;
        self.isolation = Some(Box::new(Isolation {
            range,
            bytes,
            indentation,
            name,
            reading,
            row: mem::replace(&mut self.row, selected),
            top: mem::take(&mut self.top),
            left: mem::take(&mut self.left),
            hit: self.hit.take(),
            query: mem::take(&mut self.query),
            missing: mem::take(&mut self.missing),
            notice: self.notice.take(),
        }));
    }
}
