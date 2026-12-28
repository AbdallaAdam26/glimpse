# Glimpse shared source reader

Both [desktop](../../apps/desktop/src-tauri/README.md) and [terminal](../../apps/terminal/README.md) pass an already-open regular file to `read_text(&File, limit)`. Use a fresh handle positioned at byte zero. The reader checks metadata, reads through the supplied handle with a one-byte overflow allowance, then validates the UTF-8 text and byte count. It advances the handle’s cursor and never reopens a pathname. BOMs, line endings, whitespace and Unicode are preserved. Invalid UTF-8, embedded NUL and oversized files fail.

`SOURCE_LIMIT` is 16 MiB. Desktop peeks supply their narrower 512 KiB limit. Desktop also calls `check_text` before saving. The clients own path selection and permissions. The desktop session retains the identity handle, save checks, history and notes. Core does no rendering, writing, parsing or network access.

Run `cargo test --locked --offline` here with Rust 1.96.0 and cached dependencies. Both clients’ tests use [the same navigation fixture](tests/fixtures/navigation.ts) in disposable directories. The crate uses the repository’s [MIT license](../../LICENSE) and has no runtime dependencies. Tests use [tempfile](https://github.com/Stebalien/tempfile) 3.27.0 under MIT or Apache-2.0.
