fn digits(s: &str) -> Option<u64> {
    if !s.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    s.parse().ok()
}

fn leap_days_through(year: u64) -> u64 {
    year / 4 - year / 100 + year / 400
}

pub(super) fn utc_millis(value: &str) -> Option<u64> {
    let stamp = value.strip_suffix('Z')?;
    if !stamp.is_ascii() || !matches!(stamp.len(), 19 | 23) {
        return None;
    }
    if &stamp[4..5] != "-"
        || &stamp[7..8] != "-"
        || &stamp[10..11] != "T"
        || &stamp[13..14] != ":"
        || &stamp[16..17] != ":"
    {
        return None;
    }
    let year = digits(&stamp[..4])?;
    let month = digits(&stamp[5..7])? as usize;
    let day = digits(&stamp[8..10])?;
    let hour = digits(&stamp[11..13])?;
    let minute = digits(&stamp[14..16])?;
    let second = digits(&stamp[17..19])?;
    let millis = if stamp.len() == 23 {
        digits(stamp[19..].strip_prefix('.')?)?
    } else {
        0
    };
    if year < 1970 || !(1..=12).contains(&month) || hour > 23 || minute > 59 || second > 59 {
        return None;
    }
    let prior_leaps = leap_days_through(year - 1);
    let february = 28 + leap_days_through(year) - prior_leaps;
    let months = [31, february, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if !(1..=months[month - 1]).contains(&day) {
        return None;
    }
    let days = 365 * (year - 1970) + prior_leaps - leap_days_through(1969)
        + months[..month - 1].iter().sum::<u64>()
        + day
        - 1;
    Some((((days * 24 + hour) * 60 + minute) * 60 + second) * 1000 + millis)
}
