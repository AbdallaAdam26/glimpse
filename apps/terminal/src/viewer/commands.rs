use super::Viewer;
use crate::{
    input::Key::Char,
    palette::{Commands, Palette},
};

impl Viewer<'_> {
    pub(super) fn commands(&self) -> Palette {
        let mut actions = vec![(Char('/'), "Search text")];
        if !self.query.is_empty() && !self.missing {
            actions.extend([(Char('n'), "Next match"), (Char('N'), "Previous match")]);
        }
        if self.isolation.is_some() {
            actions.push((Char('z'), "Leave isolated function"));
        } else {
            actions.push((Char(':'), "Go to line"));
            if !self.back.is_empty() {
                actions.push((Char('u'), "Go back after jump"));
            }
            if !self.forward.is_empty() {
                actions.push((Char('U'), "Go forward after jump"));
            }
            self.function_commands(&mut actions);
        }
        Palette::commands(actions, self.position(), self.visible_count())
    }

    fn function_commands(&self, actions: &mut Commands) {
        let Some(reading) = &self.reading else { return };
        actions.push((Char('@'), "File symbols"));
        for (level, label) in [
            (1, "Outline"),
            (2, "Signatures"),
            (3, "Preview"),
            (4, "Source"),
        ] {
            if level != reading.level {
                actions.push((Char(char::from(b'0' + level)), label));
            }
        }
        if reading.level == 3 {
            if reading.preview_lines > 1 {
                actions.push((Char('-'), "Fewer preview lines"));
            }
            if reading.preview_lines < crate::language::MAX_PREVIEW_LINES {
                actions.push((Char('+'), "More preview lines"));
            }
        }
        let row = reading
            .rows
            .get(self.position())
            .map_or(self.row, |r| r.source);
        let symbols = &reading.index.symbols;
        if symbols.first().is_some_and(|s| s.end_line <= row) {
            actions.push((Char('['), "Previous symbol"));
        }
        if symbols.last().is_some_and(|s| s.line > row + 1) {
            actions.push((Char(']'), "Next symbol"));
        }
        if reading.definition(row).is_some() {
            actions.push((Char('d'), "Go to local definition"));
        }
        let Some(symbol) = reading.symbol(row) else {
            return;
        };
        actions.extend([
            (Char('f'), "Fold or unfold function"),
            (Char('z'), "Isolate function"),
            (Char('i'), "Function context"),
            (Char('s'), "Source insights"),
            (Char('t'), "Call paths"),
        ]);
        if reading
            .index
            .calls
            .iter()
            .any(|call| call.target == Some(symbol.line) && call.caller.is_some())
        {
            actions.push((Char('c'), "Incoming callers"));
        }
    }
}
