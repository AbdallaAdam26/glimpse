use std::{
    fs::File,
    io::{self, Error, Read},
};

pub const SOURCE_LIMIT: u64 = 16 * 1024 * 1024;

fn check_size(size: u64, limit: u64) -> io::Result<()> {
    if size > limit {
        let label = if limit > 0 && limit.is_multiple_of(1024 * 1024) {
            format!("{} MiB", limit / (1024 * 1024))
        } else if limit > 0 && limit.is_multiple_of(1024) {
            format!("{} KiB", limit / 1024)
        } else if limit == 1 {
            "1 byte".to_owned()
        } else {
            format!("{limit} bytes")
        };
        return Err(Error::other(format!("File exceeds the {label} limit.")));
    }
    Ok(())
}

pub fn check_text(text: &str, limit: u64) -> io::Result<()> {
    check_size(text.len() as u64, limit)?;
    if text.contains('\0') {
        return Err(Error::other(
            "Only UTF-8 text without NUL bytes is supported.",
        ));
    }
    Ok(())
}

pub fn read_text(file: &File, limit: u64) -> io::Result<String> {
    let metadata = file.metadata()?;
    if !metadata.is_file() {
        return Err(Error::other("Expected a regular file."));
    }
    check_size(metadata.len(), limit)?;
    let mut text = String::new();
    file.take(limit.saturating_add(1))
        .read_to_string(&mut text)?;
    check_text(&text, limit)?;
    Ok(text)
}
