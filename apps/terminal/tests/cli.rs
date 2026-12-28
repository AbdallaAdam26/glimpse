use std::{
    fs,
    path::Path,
    process::{Command, Output},
};

fn run(path: &Path) -> Output {
    Command::new(env!("CARGO_BIN_EXE_glimpse-terminal"))
        .arg(path)
        .output()
        .unwrap()
}

#[test]
fn numbered_shared_fixture_is_read_only_and_never_enters_raw_mode_when_piped() {
    let sample = include_str!("../../../crates/core/tests/fixtures/navigation.ts");
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("session.ts");
    fs::write(&path, sample).unwrap();
    let result = run(&path);
    assert!(result.status.success());
    assert!(result.stderr.is_empty());
    let output = String::from_utf8(result.stdout).unwrap();
    assert!(!output.contains('\x1b'));
    assert!(output.starts_with("     1  export function requireAuth"));
    assert!(output.contains("     5  function validateSession"));
    assert!(output.contains("Ready 🦀"));
    assert_eq!(fs::read_to_string(&path).unwrap(), sample);
    assert_eq!(fs::read_dir(temp.path()).unwrap().count(), 1);
}

#[test]
fn escapes_control_sequences_and_preserves_blank_lines_and_unicode() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("sample");
    fs::write(
        &path,
        "a\r\n\n\t目e\u{301}\x1b]52;data\x07\r\u{9b}31m\u{202e}",
    )
    .unwrap();
    let result = run(&path);
    assert!(result.status.success());
    assert_eq!(
        String::from_utf8(result.stdout).unwrap(),
        "     1  a\n     2  \n     3      目e\u{301}\\x1b]52;data\\x07\\x0d\\x9b31m\\u{202e}\n"
    );
}

#[test]
fn fails_cleanly_for_untrusted_paths_and_unsupported_files() {
    let temp = tempfile::tempdir().unwrap();
    let missing = temp.path().join("missing\x1b[2J\nname");
    let error = run(&missing);
    assert!(!error.status.success());
    assert!(
        String::from_utf8(error.stderr)
            .unwrap()
            .contains("missing\\x1b[2J\\x0aname")
    );
    assert!(!run(temp.path()).status.success());
    let path = temp.path().join("sample");
    for invalid in [b"x\0".as_slice(), b"\xff"] {
        fs::write(&path, invalid).unwrap();
        let result = run(&path);
        assert!(!result.status.success());
        assert!(result.stdout.is_empty());
    }
    fs::File::create(&path)
        .unwrap()
        .set_len(16 * 1024 * 1024 + 1)
        .unwrap();
    assert!(!run(&path).status.success());
}

#[test]
fn plain_and_piped_directory_requests_never_list_files() {
    let temp = tempfile::tempdir().unwrap();
    fs::write(temp.path().join("unlisted"), "content").unwrap();
    for result in [
        run(temp.path()),
        Command::new(env!("CARGO_BIN_EXE_glimpse-terminal"))
            .arg("--plain")
            .arg(temp.path())
            .output()
            .unwrap(),
    ] {
        assert!(!result.status.success());
        assert!(result.stdout.is_empty());
        let error = String::from_utf8(result.stderr).unwrap();
        assert!(error.contains("interactive Unix terminal"));
        assert!(!error.contains("unlisted"));
    }
}

#[test]
fn python_plain_and_piped_output_keep_every_physical_line() {
    let dir = tempfile::tempdir().unwrap();
    let source = include_str!("fixtures/reader.py");
    let expected: String = source
        .lines()
        .enumerate()
        .map(|(i, line)| format!("{:>6}  {line}\n", i + 1))
        .collect();
    for name in ["reader.py", "reader.pyi"] {
        let path = dir.path().join(name);
        fs::write(&path, source).unwrap();
        for result in [
            run(&path),
            Command::new(env!("CARGO_BIN_EXE_glimpse-terminal"))
                .arg("--plain")
                .arg(&path)
                .output()
                .unwrap(),
        ] {
            assert!(result.status.success());
            assert!(result.stderr.is_empty());
            assert_eq!(result.stdout, expected.as_bytes());
        }
    }
}
