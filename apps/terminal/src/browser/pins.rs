use super::{Action, Entry, Position, Root};
use std::{fs::File, io};

const LIMIT: usize = 64;

struct Pin {
    trail: Vec<Entry>,
    entry: Entry,
    path: String,
    _identity: File,
}

#[derive(Default)]
pub(super) struct Pins {
    files: Vec<Pin>,
    pub visible: bool,
    pub position: Position,
}

impl Pins {
    pub fn len(&self) -> usize {
        self.files.len()
    }

    pub fn path(&self, index: usize) -> &str {
        &self.files[index].path
    }

    pub fn find(&self, trail: &[Entry], entry: &Entry) -> Option<usize> {
        self.files
            .iter()
            .position(|pin| pin.entry == *entry && pin.trail == trail)
    }

    fn remove(&mut self, index: usize) {
        self.files.remove(index);
        let selected = &mut self.position.selected;
        if *selected > index || *selected == self.files.len() {
            *selected = selected.saturating_sub(1);
        }
    }

    pub fn toggle(
        &mut self,
        root: &Root,
        trail: &[Entry],
        entry: Option<&Entry>,
    ) -> io::Result<()> {
        if self.visible {
            if !self.files.is_empty() {
                self.remove(self.position.selected);
            }
            return Ok(());
        }
        let Some(entry) = entry.filter(|e| !e.folder) else {
            return Err(io::Error::other("Select a file to pin"));
        };
        if let Some(index) = self.find(trail, entry) {
            self.remove(index);
            return Ok(());
        }
        let path = trail
            .iter()
            .chain([entry])
            .map(|e| e.name.as_str())
            .collect::<Vec<_>>()
            .join("/");
        if let Some(index) = self.files.iter().position(|pin| pin.path == path) {
            self.position.selected = index;
            return Err(io::Error::other(
                "Path changed. Remove the old pin with P then p",
            ));
        }
        if self.len() >= LIMIT {
            return Err(io::Error::other(format!(
                "{LIMIT} pins reached. Unpin a file first"
            )));
        }
        let file = root.open_file(trail, entry)?;
        self.files.push(Pin {
            trail: trail.to_vec(),
            entry: entry.clone(),
            path,
            _identity: file,
        });
        Ok(())
    }

    pub fn open(&mut self, root: &Root) -> io::Result<Action> {
        let Some(pin) = self.files.get(self.position.selected) else {
            return Ok(Action::Stay);
        };
        let text = root.read(&pin.trail, &pin.entry)?;
        self.visible = false;
        Ok(Action::View(pin.path.clone(), text))
    }
}
