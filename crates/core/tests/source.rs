use glimpse_core::{SOURCE_LIMIT, check_text, read_text};
use std::fs::{self, File};

#[test]
fn reads_the_supplied_file_after_its_path_is_replaced() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("source");
    let original = "\u{feff}🦀 e\u{301}\r\nlast\r";
    fs::write(&path, original).unwrap();
    let opened = File::open(&path).unwrap();
    fs::rename(&path, temp.path().join("previous")).unwrap();
    fs::write(&path, "other").unwrap();
    assert_eq!(read_text(&opened, SOURCE_LIMIT).unwrap(), original);
    assert_eq!(fs::read_to_string(path).unwrap(), "other");
}

#[test]
fn byte_limits_and_text_validation_apply_to_reads_and_proposed_text() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("source");
    fs::write(&path, "🦀").unwrap();
    assert_eq!(read_text(&File::open(&path).unwrap(), 4).unwrap(), "🦀");
    assert!(read_text(&File::open(&path).unwrap(), 3).is_err());
    assert!(check_text("🦀", 3).is_err());
    for invalid in [b"\xff".as_slice(), b"text\0binary"] {
        fs::write(&path, invalid).unwrap();
        assert!(read_text(&File::open(&path).unwrap(), SOURCE_LIMIT).is_err());
    }
    assert!(check_text("a\0b", SOURCE_LIMIT).is_err());
    assert_eq!(SOURCE_LIMIT, 16 * 1024 * 1024);
    File::create(&path)
        .unwrap()
        .set_len(SOURCE_LIMIT + 1)
        .unwrap();
    assert!(read_text(&File::open(&path).unwrap(), SOURCE_LIMIT).is_err());
}

#[test]
fn empty_file_is_valid() {
    let file = tempfile::tempfile().unwrap();
    assert_eq!(read_text(&file, 0).unwrap(), "");
}

#[test]
fn size_errors_use_exact_units() {
    let file = tempfile::tempfile().unwrap();
    file.set_len(SOURCE_LIMIT + 1).unwrap();
    for (limit, label) in [
        (SOURCE_LIMIT, "16 MiB"),
        (512 * 1024, "512 KiB"),
        (1025, "1025 bytes"),
        (1, "1 byte"),
        (0, "0 bytes"),
    ] {
        let error = read_text(&file, limit).unwrap_err();
        assert_eq!(
            error.to_string(),
            format!("File exceeds the {label} limit.")
        );
    }
}
