# Glimpse terminal

Open a local file from the repository root with Rust 1.96.0. Unix builds also need a C compiler for Tree-sitter. Substitute the path you want to read for the example.

```sh
cargo run --manifest-path apps/terminal/Cargo.toml -- tests/fixtures/reader/session.ts
cargo run --manifest-path apps/terminal/Cargo.toml -- --plain tests/fixtures/reader/session.ts
```

For paths named like options, use `--` before the filename, for example `cargo run --manifest-path apps/terminal/Cargo.toml -- -- --help`. To use the directory’s Rustup pin automatically, run `cargo run --locked -- <path>` inside `apps/terminal`. Rustup selects toolchains from your working directory. Each client has its own manifest and lockfile.

## Controls

| Keys | Action |
| --- | --- |
| 1 / 2 / 3 / 4 | Outline / Signatures / Preview / Source |
| [ / ] | Previous / next symbol, without wrapping |
| d | Follow a unique direct local call |
| u or Backspace | Return to the call site |
| ↑ ↓ or k j | Move one visible row |
| ← → or h l | Pan eight display cells |
| 0 | Return to the left edge |
| Page Up / Page Down or b / Space | Move one page |
| Home / End or g / G | First / last visible row |
| / then text then Enter | Find a literal, case-sensitive match starting at the current line |
| n / N | Next / previous matching line, wrapping around |
| Escape | Cancel a pending query or clear a completed search |
| q or Q | Quit while browsing |
| Ctrl-C or Ctrl-D | Quit even during search |

The current line uses reverse video. Other matching lines appear in yellow. Search moves between lines and reveals the first occurrence on each line. It uses the original text, without case folding or Unicode normalization. The viewport resizes with the terminal. Long lines pan horizontally. Width calculations respect grapheme boundaries, but font and emulator choices can affect emoji width.

## Reading JavaScript and TypeScript

Interactive Unix sessions parse JS, JSX, MJS, CJS, TS, TSX, MTS and CTS once with Tree-sitter. Outline shows top-level named functions, generators and single `const` bindings to arrow functions or function expressions. Ranges include the export and use one-based, inclusive lines. The Signatures view folds the body. Preview opens by default and adds the starting lines of the first two and last body statements where available, plus surrounding source. Source shows every line.

Try the example above. Press `1` then `d` twice to follow `requireAuth` → `validateSession` → `readCache`. Press `u` twice to reveal the original calls on lines 7 and 3. Back remembers up to 64 call sites and pans to the callee. Search also reveals hidden source lines.

The viewer checks the current line for a single call. On a declaration with no call on that line, it checks for a single call owned by the function. Resolution requires a unique same-file declaration. Member calls, imports and ambiguous sites are unsupported. Shadowing, other uses of a name and dynamic constructs can suppress valid jumps. There is no type checker or cross-file resolution.

Unsupported files, syntax errors, overlapping declaration lines, missing symbols and exceeded budgets fall back to numbered source with normal scrolling and search. Parsing has a 256 KiB input cap and a cooperative 150 ms budget including indexing. Indexing allows up to 65,536 syntax nodes, depth 96, 1,024 symbols and 4,096 calls. Plain output always bypasses parsing.

## Input and output

The viewer takes one read-only snapshot of a regular file. It resolves links to the selected target. The [shared reader](../../crates/core/README.md) accepts UTF-8 without NUL up to 16 MiB. There is no editing, file watching, persistence or connection to a live desktop buffer.

Interactive mode needs an ANSI-compatible Unix terminal on both standard input and standard output. Other platforms, redirected streams, `TERM=dumb` and `--plain` use plain output. That mode writes one numbered row per source line to stdout with no terminal commands. LF and CRLF become row breaks. A final newline adds no extra row. An empty file produces no plain rows. Errors go to stderr with a nonzero exit status. Tabs display as four spaces. Source text, paths and queries have control characters and directional overrides escaped before display.

The Unix client saves the terminal settings, enters the alternate screen and restores the settings, cursor and screen on normal exit, handled termination signals and error returns. Forced process termination such as SIGKILL cannot run cleanup.

## Verification

Run these from this directory with dependencies cached. The Python 3 check runs the built binary on a disposable Unix pseudo-terminal and verifies density changes, local jumps, folded returns, scrolling, search, resize, control escaping, unchanged bytes and terminal restoration.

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
| [tree-sitter 0.26.13](https://github.com/tree-sitter/tree-sitter) | Unix syntax trees | MIT |
| [tree-sitter-javascript 0.25.0](https://github.com/tree-sitter/tree-sitter-javascript) | JavaScript and JSX grammar | MIT |
| [tree-sitter-typescript 0.23.2](https://github.com/tree-sitter/tree-sitter-typescript) | TypeScript and TSX grammars | MIT |
| [serde_json 1.0.157](https://github.com/serde-rs/json) | Shared reader fixture assertions in tests | MIT or Apache-2.0 |
| [tempfile 3.27.0](https://github.com/Stebalien/tempfile) | Test fixtures only | MIT or Apache-2.0 |
