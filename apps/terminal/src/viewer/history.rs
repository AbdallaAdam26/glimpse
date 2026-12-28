use super::{Viewer, folds::Fold};
use crate::language::Call;

const LIMIT: usize = 64;

pub(super) struct Position {
    row: usize,
    raw: bool,
    folded: bool,
    offset: usize,
    left: usize,
    hit: Option<(usize, usize)>,
}

impl Viewer<'_> {
    fn snapshot(&self) -> Position {
        let position = self.position();
        let origin = self.reading.as_ref().and_then(|r| r.rows.get(position));
        let row = origin.map_or(self.row, |r| r.source);
        Position {
            row,
            raw: origin.is_none_or(|r| r.title.is_none()),
            folded: self
                .reading
                .as_ref()
                .is_some_and(|r| r.folds.get(&row) == Some(&Fold::Closed)),
            offset: position.saturating_sub(self.top),
            left: self.left,
            hit: self.hit,
        }
    }

    fn remember(&mut self, origin: Position) {
        self.forward.clear();
        if self.back.len() == LIMIT {
            self.back.pop_front();
        }
        self.back.push_back(origin);
    }

    pub(super) fn remember_call(&mut self, call: Call<'_>, offset: usize) {
        let row = call.line - 1;
        self.remember(Position {
            row,
            raw: true,
            folded: false,
            offset,
            left: 0,
            hit: self.hit_at(row, call.column, call.name.len()),
        });
    }

    pub(super) fn jump(&mut self, row: usize, column: usize, bytes: usize) {
        let origin = self.snapshot();
        let offset = origin.offset;
        self.remember(origin);
        self.reveal(row, column, bytes);
        self.left = 0;
        self.top = self.position().saturating_sub(offset);
    }

    pub(super) fn travel(&mut self, forward: bool) {
        let current = self.snapshot();
        let (from, to, empty) = if forward {
            (&mut self.forward, &mut self.back, "No later jump")
        } else {
            (&mut self.back, &mut self.forward, "No earlier jump")
        };
        let Some(destination) = from.pop_back() else {
            self.notice = Some(empty.into());
            return;
        };
        to.push_back(current);
        self.row = destination.row;
        if let Some(reading) = &mut self.reading {
            if !destination.folded {
                reading.unfold_destination(self.row);
            }
            reading.project(self.starts.len(), destination.raw.then_some(self.row));
        }
        self.top = self.position().saturating_sub(destination.offset);
        self.left = destination.left;
        self.hit = destination.hit;
    }
}
