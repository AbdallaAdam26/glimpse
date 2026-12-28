use std::{borrow::Cow, fmt::Write};

fn unsafe_char(ch: char) -> bool {
    ch.is_control()
        || matches!(ch, '\u{61c}' | '\u{200e}' | '\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
}

pub fn escape(text: &str) -> Cow<'_, str> {
    if !text.contains(unsafe_char) {
        return Cow::Borrowed(text);
    }
    let mut out = String::new();
    for ch in text.chars() {
        match ch {
            '\t' => out.push_str("    "),
            ch if ch.is_control() => write!(out, "\\x{:02x}", ch as u32).unwrap(),
            ch if unsafe_char(ch) => write!(out, "\\u{{{:x}}}", ch as u32).unwrap(),
            _ => out.push(ch),
        }
    }
    Cow::Owned(out)
}

#[cfg(unix)]
pub fn crop(text: &str, left: usize, width: usize) -> String {
    crop_styled(text, left, width, |_| "").0
}

#[cfg(unix)]
pub fn color_enabled() -> bool {
    std::env::var_os("NO_COLOR").is_none_or(|value| value.is_empty())
}

#[cfg(unix)]
pub fn write_title(out: &mut String, title: &str, width: usize, color: bool) {
    let style = if color { "\x1b[1;36m" } else { "\x1b[1m" };
    write!(out, "{style}{}\x1b[0m", crop(title, 0, width)).unwrap();
}

#[cfg(unix)]
pub fn crop_styled(
    text: &str,
    left: usize,
    width: usize,
    mut style: impl FnMut(usize) -> &'static str,
) -> (String, usize) {
    use unicode_segmentation::UnicodeSegmentation;
    use unicode_width::UnicodeWidthStr;
    let mut out = String::new();
    let mut column = 0;
    let mut current = "";
    for (byte, cluster) in text.grapheme_indices(true) {
        let shown = escape(cluster);
        let end = column + shown.width();
        if end > left.saturating_add(width) {
            break;
        }
        if column >= left {
            let next = style(byte);
            if next != current {
                out.push_str(if next.is_empty() { "\x1b[39m" } else { next });
                current = next;
            }
            out.push_str(&shown);
        } else if end > left {
            out.push_str(&" ".repeat(end - left));
        }
        column = end;
    }
    if !current.is_empty() {
        out.push_str("\x1b[39m");
    }
    (out, column.saturating_sub(left))
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn clipping_preserves_graphemes_and_cell_positions() {
        assert_eq!(crop("e\u{301}中👩‍💻", 0, 4), "e\u{301}中");
        assert_eq!(crop("e\u{301}中👩‍💻", 1, 4), "中👩‍💻");
        assert_eq!(crop("中x", 1, 2), " x");
        assert_eq!(crop("a\tb", 0, 6), "a    b");
        assert_eq!(crop("a\x1b[2J", 0, 5), "a\\x1b");
    }
}
