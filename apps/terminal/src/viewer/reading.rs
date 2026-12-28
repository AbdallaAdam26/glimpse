use super::{folds::Fold, navigation::Back};
use crate::language::{Call, Structure};
use std::collections::{BTreeMap, VecDeque};

pub(super) struct Row {
    pub source: usize,
    pub title: Option<String>,
}

pub(super) struct Reading<'a> {
    pub index: Structure<'a>,
    pub rows: Vec<Row>,
    pub level: u8,
    pub folds: BTreeMap<usize, Fold>,
    pub back: VecDeque<Back<'a>>,
    pub notice: Option<&'static str>,
}

impl<'a> Reading<'a> {
    pub fn new(index: Structure<'a>, count: usize) -> Self {
        let mut reading = Self {
            index,
            rows: Vec::new(),
            level: 3,
            folds: BTreeMap::new(),
            back: VecDeque::new(),
            notice: None,
        };
        reading.project(count, None);
        reading
    }

    pub fn remember(&mut self, destination: Back<'a>) {
        if self.back.len() == 64 {
            self.back.pop_front();
        }
        self.back.push_back(destination);
    }

    pub fn label(&self) -> &'static str {
        match self.level {
            1 => "1 Outline",
            2 => "2 Signatures",
            3 => "3 Preview",
            _ => "4 Source",
        }
    }

    pub fn project(&mut self, count: usize, reveal: Option<usize>) {
        self.rows.clear();
        if self.level == 4 && !self.folds.values().any(|mode| *mode == Fold::Closed) {
            return;
        }
        let mut next = 0;
        let raw = |source| Row {
            source,
            title: None,
        };
        for symbol in &self.index.symbols {
            let source = symbol.line - 1;
            if self.level >= 3 {
                self.rows.extend((next..source).map(raw));
            }
            let mode = self.folds.get(&source);
            if mode == Some(&Fold::Open) || (mode.is_none() && self.level == 4) {
                self.rows.extend((source..symbol.end_line).map(raw));
            } else {
                let title = match mode {
                    Some(Fold::Closed) => {
                        format!("▸ L{}–{}  {}", symbol.line, symbol.end_line, symbol.name)
                    }
                    _ if self.level == 1 => {
                        format!("{}  L{}–{}", symbol.name, symbol.line, symbol.end_line)
                    }
                    _ => format!(
                        "{} …  L{}–{}",
                        symbol.signature, symbol.line, symbol.end_line
                    ),
                };
                self.rows.push(Row {
                    source,
                    title: Some(title),
                });
                if mode.is_none() && self.level == 3 {
                    self.rows
                        .extend(symbol.preview.iter().map(|line| raw(line - 1)));
                }
            }
            next = symbol.end_line;
        }
        if self.level >= 3 {
            self.rows.extend((next..count).map(raw));
        }
        if let Some(source) = reveal {
            match self.rows.binary_search_by_key(&source, |row| row.source) {
                Ok(i) => self.rows[i] = raw(source),
                Err(i) => self.rows.insert(i, raw(source)),
            }
        }
    }

    pub fn position(&self, source: usize) -> usize {
        if self.rows.is_empty() {
            return source;
        }
        match self.rows.binary_search_by_key(&source, |row| row.source) {
            Ok(i) => i,
            Err(i) => self
                .owner(source)
                .and_then(|start| self.rows.binary_search_by_key(&start, |r| r.source).ok())
                .unwrap_or(i.saturating_sub(1)),
        }
    }

    pub fn definition(&self, source: usize) -> Option<(Call<'a>, usize)> {
        let line = source + 1;
        let mut exact = self.index.calls.iter().filter(|c| c.line == line);
        let call = if let Some(first) = exact.next() {
            if exact.next().is_some() {
                return None;
            }
            first
        } else {
            let mut owned = self.index.calls.iter().filter(|c| c.caller == Some(line));
            let first = owned.next()?;
            if owned.next().is_some() {
                return None;
            }
            first
        };
        Some((*call, call.target?))
    }
}
