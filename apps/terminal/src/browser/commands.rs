use super::Browser;
use crate::{
    input::Key::{self, Char},
    palette::Palette,
};

impl Browser {
    pub(super) fn commands(&self) -> Palette {
        if self.pins.visible {
            let mut actions = vec![(Char('P'), "Back to folder")];
            if self.pins.len() > 0 {
                actions.extend([
                    (Key::Enter, "Open pinned file"),
                    (Char('/'), "Filter pinned paths"),
                ]);
            }
            return Palette::commands(actions, self.pins.position.selected, self.pins.len());
        }
        let mut actions = vec![
            (Key::QuickOpen, "Quick Open"),
            (Key::FindFiles, "Find in Files"),
            (Key::FindSymbols, "Workspace Symbols"),
            (Char('i'), "Reading guide"),
        ];
        let entries = &self.page.listing.entries;
        let selected = self.page.position.selected;
        if let Some(entry) = entries.get(selected) {
            actions.push((Char('/'), "Filter folder entries"));
            actions.push((
                Key::Enter,
                if entry.folder {
                    "Open selected folder"
                } else {
                    "Open selected file"
                },
            ));
        }
        if !self.parents.is_empty() {
            actions.push((Char('h'), "Parent folder"));
        }
        if self.pins.len() > 0 {
            actions.push((Char('P'), "Show pinned files"));
        }
        actions.push((Char('r'), "Refresh folder"));
        Palette::commands(actions, selected, entries.len())
    }
}
