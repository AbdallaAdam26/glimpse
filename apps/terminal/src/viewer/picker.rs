use super::Viewer;
use crate::{input::Key, menu::Menu};

pub(super) type Picker<'a> = Menu<'a, usize>;

impl Viewer<'_> {
    pub(super) fn show_picker(&mut self) {
        let Some(reading) = &self.reading else {
            self.notice = Some("No symbols in this file".into());
            return;
        };
        self.picker = Some(Menu::new(
            reading
                .index
                .symbols
                .iter()
                .map(|s| (s.line, s.name))
                .collect(),
        ));
    }

    pub(super) fn handle_picker(&mut self, key: Key, page: usize) {
        if let Some(line) = Menu::route(&mut self.picker, key, page) {
            self.jump(line - 1, 0, 0);
        }
    }
}
