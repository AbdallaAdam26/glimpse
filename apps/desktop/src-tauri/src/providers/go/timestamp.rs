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
    if !value.is_ascii() {
        return None;
    }
    let (stamp, tail) = value.split_at_checked(19)?;
    let (millis, zone) = fraction(tail)?;
    let offset = offset_millis(zone)?;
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
    let local = (((days * 24 + hour) * 60 + minute) * 60 + second) * 1000 + millis;
    local.checked_add_signed(-offset)
}

fn fraction(tail: &str) -> Option<(u64, &str)> {
    let Some(rest) = tail.strip_prefix(['.', ',']) else {
        return Some((0, tail));
    };
    let n = rest.bytes().take_while(u8::is_ascii_digit).count();
    let len = n.min(3);
    let millis = digits(&rest[..len])? * 10u64.pow((3 - len) as u32);
    Some((millis, &rest[n..]))
}

fn offset_millis(zone: &str) -> Option<i64> {
    if zone == "Z" {
        return Some(0);
    }
    let (sign, offset) = zone.split_at_checked(1)?;
    let (hours, minutes) = offset.split_at_checked(2)?;
    let hours = digits(hours)?;
    let minutes = match minutes {
        "" => 0,
        _ if minutes.len() == 2 => digits(minutes)?,
        _ if minutes.len() == 3 => digits(minutes.strip_prefix(':')?)?,
        _ => return None,
    };
    if hours > 23 || minutes > 59 {
        return None;
    }
    let millis = ((hours * 60 + minutes) * 60_000) as i64;
    match sign {
        "+" => Some(millis),
        "-" => Some(-millis),
        _ => None,
    }
}
