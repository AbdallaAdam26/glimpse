use super::Options;
use regex::{Regex, RegexBuilder};
use std::{io, ops::Range, sync::LazyLock, time::Instant};

static WORD: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"[\p{L}\p{M}\p{N}\p{Pc}$\u{200C}\u{200D}]").expect("valid word character class")
});

fn word(ch: char) -> bool {
    WORD.is_match(ch.encode_utf8(&mut [0; 4]))
}

pub(super) enum Matcher<'a> {
    Literal(&'a str),
    Configured { literal: Regex, whole_word: bool },
}

impl<'a> Matcher<'a> {
    pub(super) fn new(query: &'a str, options: &Options) -> io::Result<Self> {
        if !options.ignore_case && !options.whole_word {
            return Ok(Self::Literal(query));
        }
        let literal = RegexBuilder::new(&regex::escape(query))
            .case_insensitive(options.ignore_case)
            .build()
            .map_err(io::Error::other)?;
        Ok(Self::Configured {
            literal,
            whole_word: options.whole_word,
        })
    }

    pub(super) fn first(&self, line: &str, deadline: Instant) -> Result<Option<Range<usize>>, ()> {
        let (literal, whole_word) = match self {
            Self::Literal(query) => {
                return Ok(line.find(query).map(|start| start..start + query.len()));
            }
            Self::Configured {
                literal,
                whole_word,
            } => (literal, *whole_word),
        };
        let mut start = 0;
        while let Some(found) = literal.find_at(line, start) {
            if !whole_word
                || (!line[..found.start()].chars().next_back().is_some_and(word)
                    && !line[found.end()..].chars().next().is_some_and(word))
            {
                return Ok(Some(found.range()));
            }
            if Instant::now() >= deadline {
                return Err(());
            }
            start = line.ceil_char_boundary(found.start() + 1);
        }
        Ok(None)
    }
}
