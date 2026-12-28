use std::io;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Key {
    Char(char),
    Escape,
    Backspace,
    Enter,
    Up,
    Down,
    Right,
    Left,
    PageUp,
    PageDown,
    Home,
    End,
    Palette,
    QuickOpen,
    FindFiles,
    FindSymbols,
    Quit,
    Ignore,
}

fn byte() -> io::Result<Option<u8>> {
    let mut buf = [0];
    match rustix::io::read(io::stdin(), &mut buf) {
        Ok(0) | Err(rustix::io::Errno::INTR) => Ok(None),
        Ok(_) => Ok(Some(buf[0])),
        Err(err) => Err(err.into()),
    }
}

fn escape() -> io::Result<Key> {
    let Some(prefix) = byte()? else {
        return Ok(Key::Escape);
    };
    if !matches!(prefix, b'[' | b'O') {
        return Ok(Key::Ignore);
    }
    let mut seq = Vec::new();
    while seq.len() < 16 {
        let Some(b) = byte()? else {
            return Ok(Key::Ignore);
        };
        seq.push(b);
        if (0x40..=0x7e).contains(&b) {
            break;
        }
    }
    Ok(match seq.as_slice() {
        b"A" => Key::Up,
        b"B" => Key::Down,
        b"C" => Key::Right,
        b"D" => Key::Left,
        b"H" | b"1~" => Key::Home,
        b"F" | b"4~" => Key::End,
        b"5~" => Key::PageUp,
        b"6~" => Key::PageDown,
        _ => Key::Ignore,
    })
}

pub fn read() -> io::Result<Option<Key>> {
    let Some(first) = byte()? else {
        return Ok(None);
    };
    Ok(Some(match first {
        3 | 4 => Key::Quit,
        6 => Key::FindFiles,
        11 => Key::Palette,
        16 => Key::QuickOpen,
        20 => Key::FindSymbols,
        27 => escape()?,
        8 | 127 => Key::Backspace,
        10 | 13 => Key::Enter,
        32..=126 => Key::Char(first as char),
        0xc2..=0xf4 => {
            let mut buf = [first; 4];
            let len = first.leading_ones() as usize;
            for b in &mut buf[1..len] {
                let Some(next) = byte()? else { return Ok(None) };
                *b = next;
            }
            std::str::from_utf8(&buf[..len])
                .ok()
                .and_then(|s| s.chars().next())
                .map_or(Key::Ignore, Key::Char)
        }
        _ => Key::Ignore,
    }))
}
