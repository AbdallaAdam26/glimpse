use super::Viewer;
use crate::language::Call;

pub(super) enum Back<'a> {
    Call(Call<'a>),
    Origin {
        row: usize,
        raw: bool,
        offset: usize,
        left: usize,
        hit: Option<(usize, usize)>,
    },
}

impl<'a> Viewer<'a> {
    pub(super) fn remember(&mut self, destination: Back<'a>) {
        if self.back.len() == 64 {
            self.back.pop_front();
        }
        self.back.push_back(destination);
    }

    pub(super) fn jump(&mut self, row: usize, column: usize, bytes: usize) {
        let position = self.position();
        let offset = position.saturating_sub(self.top);
        let origin = self.reading.as_ref().and_then(|r| r.rows.get(position));
        self.remember(Back::Origin {
            row: origin.map_or(self.row, |r| r.source),
            raw: origin.is_none_or(|r| r.title.is_none()),
            offset,
            left: self.left,
            hit: self.hit,
        });
        self.reveal(row, column, bytes);
        self.left = 0;
        self.top = self.position().saturating_sub(offset);
    }

    pub(super) fn go_back(&mut self) {
        match self.back.pop_back() {
            None => self.notice = Some("No earlier jump".into()),
            Some(Back::Call(call)) => {
                let offset = self.position().saturating_sub(self.top);
                self.reveal(call.line - 1, call.column, call.name.len());
                self.left = 0;
                self.top = self.position().saturating_sub(offset);
            }
            Some(Back::Origin {
                row,
                raw,
                offset,
                left,
                hit,
            }) => {
                if let Some(reading) = &mut self.reading {
                    if raw {
                        reading.unfold_destination(row);
                    }
                    reading.project(self.starts.len(), raw.then_some(row));
                }
                self.row = row;
                self.top = self.position().saturating_sub(offset);
                self.left = left;
                self.hit = hit;
            }
        }
    }
}
