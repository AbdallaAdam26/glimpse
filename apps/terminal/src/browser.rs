mod commands;
mod filter;
mod find;
mod guide;
mod pins;
mod quick;
mod render;
mod resume;
mod rules;
mod scope;

use crate::input::Key;
pub(crate) use resume::{Destination, Resume};
pub(crate) use scope::reload_direct;
use scope::{Entry, Listing, Root};
use std::{io, path::Path};

const MAX_DEPTH: usize = 32;

pub enum Action {
    Stay,
    View(Source, String),
    Quit,
}

pub struct Source {
    pub label: String,
    pub hit: Option<(usize, usize, String)>,
    trail: Vec<Entry>,
    entry: Entry,
    _identity: std::fs::File,
}

impl Source {
    fn open(root: &Root, trail: &[Entry], entry: &Entry, label: &str) -> io::Result<Action> {
        let (source, text) = Self::read(root, trail, entry, label, |_| Ok(()))?;
        Ok(Action::View(source, text))
    }

    fn read(
        root: &Root,
        trail: &[Entry],
        entry: &Entry,
        label: &str,
        reserve: impl FnOnce(u64) -> io::Result<()>,
    ) -> io::Result<(Self, String)> {
        let (file, text) = root.read_with(trail, entry, reserve)?;
        Ok((
            Self {
                label: label.into(),
                hit: None,
                trail: trail.to_vec(),
                entry: entry.clone(),
                _identity: file,
            },
            text,
        ))
    }

    pub fn reload(&self, browser: &Browser) -> io::Result<String> {
        browser
            .root
            .read(&self.trail, &self.entry)
            .map(|(_, text)| text)
    }
}

struct Page {
    listing: Listing,
    position: Position,
}

#[derive(Default)]
struct Position {
    selected: usize,
    top: usize,
}

impl Page {
    fn new(listing: Listing) -> Self {
        Self {
            listing,
            position: Position::default(),
        }
    }
}

pub struct Browser {
    root: Root,
    label: String,
    trail: Vec<Entry>,
    parents: Vec<Page>,
    page: Page,
    pins: pins::Pins,
    filter: Option<filter::Filter>,
    guide: Option<guide::Guide>,
    palette: Option<crate::palette::Palette>,
    help: crate::help::Help,
    notice: Option<String>,
}

impl Browser {
    pub fn new(path: &Path) -> io::Result<Self> {
        let root = Root::new(path)?;
        let page = Page::new(root.list(&[])?);
        Ok(Self {
            root,
            label: path.to_string_lossy().into_owned(),
            trail: Vec::new(),
            parents: Vec::new(),
            page,
            pins: pins::Pins::default(),
            filter: None,
            guide: None,
            palette: None,
            help: Default::default(),
            notice: None,
        })
    }

    fn position(&mut self) -> (&mut Position, usize) {
        if let Some(filter) = &mut self.filter {
            (&mut filter.position, filter.matches.len())
        } else if self.pins.visible {
            let count = self.pins.len();
            (&mut self.pins.position, count)
        } else {
            (&mut self.page.position, self.page.listing.entries.len())
        }
    }

    fn enter(&mut self) -> io::Result<Action> {
        if self.pins.visible {
            return self.pins.open(&self.root);
        }
        let Some(entry) = self.page.listing.entries.get(self.page.position.selected) else {
            return Ok(Action::Stay);
        };
        if !entry.folder {
            return Source::open(&self.root, &self.trail, entry, &entry.name);
        }
        if self.trail.len() >= MAX_DEPTH {
            return Err(io::Error::other("Folder depth limit reached"));
        }
        self.trail.push(entry.clone());
        match self.root.list(&self.trail) {
            Ok(listing) => self
                .parents
                .push(std::mem::replace(&mut self.page, Page::new(listing))),
            Err(err) => {
                self.trail.pop();
                return Err(err);
            }
        }
        Ok(Action::Stay)
    }

    pub fn handle(&mut self, key: Key, rows: usize) -> Action {
        let key = if self.palette.is_some() && key != Key::Quit {
            let Some(action) = crate::palette::Palette::route(&mut self.palette, key, rows) else {
                return Action::Stay;
            };
            action
        } else if key == Key::Palette {
            if !self.help.open && self.filter.is_none() && self.guide.is_none() {
                self.palette = Some(self.commands());
            }
            return Action::Stay;
        } else {
            key
        };
        if self.filter.is_none() && self.help.handle(&key, rows) {
            return Action::Stay;
        }
        self.notice = None;
        if self.guide.is_some() {
            return self.guide_key(key);
        }
        if self.filter.is_some()
            && matches!(
                key,
                Key::Char(_) | Key::Backspace | Key::Escape | Key::Enter | Key::Left | Key::Right
            )
        {
            return self.filter_key(key);
        }
        if key == Key::Char('i') && !self.pins.visible && self.filter.is_none() {
            match guide::Guide::load(&self.root) {
                Ok(guide) => self.guide = Some(guide),
                Err(err) => self.notice = Some(format!("Cannot scan: {err}")),
            }
            return Action::Stay;
        }
        if matches!(key, Key::FindFiles | Key::FindSymbols)
            && self.filter.is_none()
            && !self.pins.visible
        {
            let kind = if key == Key::FindSymbols {
                find::Kind::Symbols
            } else {
                find::Kind::Text
            };
            self.filter = Some(filter::Filter::find(kind));
            return Action::Stay;
        }
        if key == Key::QuickOpen && self.filter.is_none() && !self.pins.visible {
            match quick::Quick::scan(&self.root) {
                Ok(scan) => self.filter = Some(filter::Filter::quick(scan)),
                Err(err) => self.notice = Some(format!("Cannot scan: {err}")),
            }
            return Action::Stay;
        }
        let pins = self.pins.visible;
        let (position, count) = self.position();
        let last = count.saturating_sub(1);
        let selected = &mut position.selected;
        match key {
            Key::Char('/') => self.filter = Some(filter::Filter::new(count, *selected)),
            Key::Char('P') => self.pins.visible = !self.pins.visible,
            Key::Char('p') => {
                let entry = self.page.listing.entries.get(self.page.position.selected);
                if let Err(err) = self.pins.toggle(&self.root, &self.trail, entry) {
                    self.notice = Some(err.to_string());
                }
            }
            Key::Char('q' | 'h') | Key::Left | Key::Backspace | Key::Escape if pins => {
                self.pins.visible = false;
            }
            Key::Quit | Key::Char('q' | 'Q') => return Action::Quit,
            Key::Down | Key::Char('j') => *selected = (*selected + 1).min(last),
            Key::Up | Key::Char('k') => *selected = selected.saturating_sub(1),
            Key::PageDown | Key::Char(' ') => *selected = (*selected + rows).min(last),
            Key::PageUp | Key::Char('b') => *selected = selected.saturating_sub(rows),
            Key::Home | Key::Char('g') => *selected = 0,
            Key::End | Key::Char('G') => *selected = last,
            Key::Left | Key::Backspace | Key::Escape | Key::Char('h') => {
                if let Some(page) = self.parents.pop() {
                    self.trail.pop();
                    self.page = page;
                }
            }
            Key::Right | Key::Enter | Key::Char('l') => match self.enter() {
                Ok(action) => return action,
                Err(err) => self.notice = Some(format!("Cannot open: {err}")),
            },
            Key::Char('r') if !pins => match self.root.list(&self.trail) {
                Ok(listing) => {
                    let selected = &mut self.page.position.selected;
                    let old = self.page.listing.entries.get(*selected);
                    *selected = old
                        .and_then(|entry| listing.entries.iter().position(|e| e.name == entry.name))
                        .unwrap_or(0);
                    self.page.listing = listing;
                }
                Err(err) => self.notice = Some(format!("Cannot refresh: {err}")),
            },
            _ => {}
        }
        Action::Stay
    }
}

#[cfg(test)]
mod tests;
