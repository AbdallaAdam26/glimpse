use super::Reading;
use crate::language::Symbol;

#[derive(PartialEq, Eq)]
pub(super) enum Fold {
    Closed,
    Open,
}

impl<'a> Reading<'a> {
    pub fn symbol(&self, source: usize) -> Option<&Symbol<'a>> {
        self.index
            .symbols
            .iter()
            .find(|s| s.line <= source + 1 && s.end_line > source)
    }

    pub fn owner(&self, source: usize) -> Option<usize> {
        self.symbol(source).map(|s| s.line - 1)
    }

    pub fn toggle(&mut self, source: usize) -> Option<usize> {
        let start = self.owner(source)?;
        let open = match self.folds.get(&start) {
            Some(Fold::Closed) => true,
            Some(Fold::Open) => false,
            None => self.level <= 2 && source == start,
        };
        self.folds
            .insert(start, if open { Fold::Open } else { Fold::Closed });
        Some(start)
    }

    pub fn unfold_destination(&mut self, source: usize) {
        if let Some(start) = self.owner(source)
            && self.folds.get(&start) == Some(&Fold::Closed)
        {
            self.folds.insert(start, Fold::Open);
        }
    }

    pub fn change_level(&mut self, level: u8, count: usize, source: usize, hit: bool) {
        if level != self.level {
            self.folds.retain(|_, mode| *mode == Fold::Closed);
            self.level = level;
        }
        let focus =
            (hit || self.owner(source).is_some_and(|start| start != source)).then_some(source);
        self.project(count, focus);
    }
}
