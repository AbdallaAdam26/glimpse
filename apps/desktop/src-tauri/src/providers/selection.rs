pub(super) const MAX_SAFE_INTEGER: u64 = (1 << 53) - 1;
pub(super) const MAX_SOURCE_BYTES: usize = 128 * 1024;
pub(super) const MAX_SOURCE_UNITS: u64 = 128_000;

pub struct Selection<'a> {
    pub request_id: &'a str,
    pub revision: u64,
    pub from: u64,
    pub to: u64,
    pub first_line: u64,
    pub complete: bool,
    pub source: &'a str,
}

impl Selection<'_> {
    pub(super) fn valid(&self) -> bool {
        self.complete
            && valid_id(self.request_id)
            && self.revision <= MAX_SAFE_INTEGER
            && self.from < self.to
            && self.to <= MAX_SAFE_INTEGER
            && (1..=self.from + 1).contains(&self.first_line)
            && self.to - self.from <= MAX_SOURCE_UNITS
            && self.source.len() <= MAX_SOURCE_BYTES
            && self
                .source
                .chars()
                .any(|c| !c.is_whitespace() && c != '\u{feff}')
            && !self.source.contains(['\r', '\0'])
            && self.source.encode_utf16().count() as u64 == self.to - self.from
            && !super::source_guard::flagged(self.source)
    }
}

fn valid_id(id: &str) -> bool {
    if !(7..=43).contains(&id.len()) {
        return false;
    }
    let mut parts = id.split('-');
    for _ in 0..4 {
        let Some(part) = parts.next() else {
            return false;
        };
        if !part.bytes().all(|c| c.is_ascii_digit())
            || (part.len() > 1 && part.starts_with('0'))
            || part.parse::<u32>().is_err()
        {
            return false;
        }
    }
    parts.next().is_none()
}
