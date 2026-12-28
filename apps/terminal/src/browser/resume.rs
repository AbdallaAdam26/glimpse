use super::{Entry, Source};
use crate::viewer::Place;
use std::{
    collections::VecDeque,
    fs::File,
    hash::{BuildHasher, RandomState},
};

const LIMIT: usize = 32;

pub(crate) enum Destination {
    Start,
    Match((usize, usize, String)),
    Resume(Place),
}

struct Saved {
    trail: Vec<Entry>,
    entry: Entry,
    _identity: File,
    bytes: usize,
    fingerprint: u64,
    place: Place,
}

#[derive(Default)]
pub(crate) struct Resume {
    recent: VecDeque<Saved>,
    hasher: RandomState,
}

impl Resume {
    pub fn destination(&mut self, source: &mut Source, text: &str) -> Destination {
        let previous = self
            .recent
            .iter()
            .position(|saved| {
                saved.entry.name == source.entry.name
                    && saved
                        .trail
                        .iter()
                        .map(|e| &e.name)
                        .eq(source.trail.iter().map(|e| &e.name))
            })
            .and_then(|index| self.recent.remove(index));
        if let Some(hit) = source.hit.take() {
            return Destination::Match(hit);
        }
        if let Some(saved) = previous
            && saved.trail == source.trail
            && saved.entry == source.entry
            && saved.bytes == text.len()
            && saved.fingerprint == self.hasher.hash_one(text)
        {
            return Destination::Resume(saved.place);
        }
        Destination::Start
    }

    pub fn remember(&mut self, source: Source, text: &str, place: Place) {
        if self.recent.len() == LIMIT {
            self.recent.pop_front();
        }
        self.recent.push_back(Saved {
            trail: source.trail,
            entry: source.entry,
            _identity: source._identity,
            bytes: text.len(),
            fingerprint: self.hasher.hash_one(text),
            place,
        });
    }
}

#[cfg(test)]
mod tests;
