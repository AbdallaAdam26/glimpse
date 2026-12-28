# Glimpse terminal

Open a local file from the repository root with Rust 1.96.0. Substitute the path you want to read for the example.

```sh
cargo run --manifest-path apps/terminal/Cargo.toml -- crates/core/tests/fixtures/navigation.ts
cargo run --manifest-path apps/terminal/Cargo.toml -- --plain crates/core/tests/fixtures/navigation.ts
```

For paths named like options, use `--` before the filename, for example `cargo run --manifest-path apps/terminal/Cargo.toml -- -- --help`. To use the directory’s Rustup pin automatically, run `cargo run --locked -- <path>` inside `apps/terminal`. Rustup selects toolchains from your working directory. Each client has its own manifest and lockfile.

## Controls

| Keys | Action |
| --- | --- |
| ↑ ↓ or k j | Move one source line |
| ← → or h l | Pan eight display cells |
| 0 | Return to the left edge |
| Page Up / Page Down or b / Space | Move one page |
| Home / End or g / G | First / last line |
| / then text then Enter | Find a literal, case-sensitive match starting at the current line |
| n / N | Next / previous matching line, wrapping around |
| Escape | Cancel a pending query or clear a completed search |
| q or Q | Quit while browsing |
| Ctrl-C or Ctrl-D | Quit even during search |

The current line uses reverse video. Other matching lines appear in yellow. Search moves between lines and reveals the first occurrence on each line. It uses the original text, without case folding or Unicode normalization. The viewport resizes with the terminal. Long lines pan horizontally. Width calculations respect grapheme boundaries, but font and emulator choices can affect emoji width.

## Input and output

The viewer takes one read-only snapshot of a regular file. It resolves links to the selected target. The [shared reader](../../crates/core/README.md) accepts UTF-8 without NUL up to 16 MiB. There is no editing, file watching, persistence, parser, folding or connection to a live desktop buffer.

Interactive mode needs an ANSI-compatible Unix terminal on both standard input and standard output. Other platforms, redirected streams, `TERM=dumb` and `--plain` use plain output. That mode writes one numbered row per source line to stdout with no terminal commands. LF and CRLF become row breaks. A final newline adds no extra row. An empty file produces no plain rows. Errors go to stderr with a nonzero exit status. Tabs display as four spaces. Source text, paths and queries have control characters and directional overrides escaped before display.

The Unix client saves the terminal settings, enters the alternate screen and restores the settings, cursor and screen on normal exit, handled termination signals and error returns. Forced process termination such as SIGKILL cannot run cleanup.

## Verification

Run these from this directory with dependencies cached. The Python 3 check runs the built binary on a disposable Unix pseudo-terminal and verifies scrolling, search, resize, control escaping, unchanged bytes and terminal restoration.

```sh
cargo fmt --check
cargo test --locked --offline
cargo clippy --locked --offline --all-targets -- -D warnings
cargo build --locked --offline
python3 tests/terminal.py target/debug/glimpse-terminal
```

## Dependencies

This client uses the repository’s [MIT license](../../LICENSE). Third-party packages come from crates.io. See `Cargo.lock` for the full resolution.

| Direct dependency | Purpose | License options |
| --- | --- | --- |
| [rustix 1.1.6](https://github.com/bytecodealliance/rustix) | Unix file handles, terminal attributes and size | Apache-2.0 with LLVM exception, Apache-2.0 or MIT |
| [signal-hook 0.3.18](https://github.com/vorner/signal-hook) | Unix termination flags | Apache-2.0 or MIT |
| [unicode-segmentation 1.13.3](https://github.com/unicode-rs/unicode-segmentation) | Grapheme boundaries | MIT or Apache-2.0 |
| [unicode-width 0.2.3](https://github.com/unicode-rs/unicode-width) | Display cell widths | MIT or Apache-2.0 |
| [tempfile 3.27.0](https://github.com/Stebalien/tempfile) | Test fixtures only | MIT or Apache-2.0 |
