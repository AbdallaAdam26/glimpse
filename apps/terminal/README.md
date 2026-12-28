# Glimpse terminal

Open a local file or folder from the repository root with Rust 1.96.0. Unix builds also need a C compiler for Tree-sitter. Substitute the path you want to read for the example.

```sh
cargo run --manifest-path apps/terminal/Cargo.toml -- tests/fixtures/reader
cargo run --manifest-path apps/terminal/Cargo.toml -- tests/fixtures/reader/session.ts
cargo run --manifest-path apps/terminal/Cargo.toml -- apps/terminal/tests/fixtures/reader.py
cargo run --manifest-path apps/terminal/Cargo.toml -- --plain tests/fixtures/reader/session.ts
```

For paths named like options, use `--` before the filename, for example `cargo run --manifest-path apps/terminal/Cargo.toml -- -- --help`. To use the directory’s Rustup pin automatically, run `cargo run --locked -- <path>` inside `apps/terminal`. Rustup selects toolchains from your working directory. Each client has its own manifest and lockfile.

## Command palette

Press Ctrl+K in the interactive reader or folder browser to see actions for the current view and their shortcuts. Type part of an action name to filter by case-insensitive substring. The filter accepts up to 256 UTF-8 bytes. Backspace removes one grapheme. Use ↑/↓, Page Up/Down or Home/End to select. Enter activates the highlighted action and stays in the palette if there are no matches. Escape cancels without moving the selection or clearing a search. Printable keys including `q`, `?` and `r` type into the filter. Ctrl-C and Ctrl-D still quit.

In a folder, try `guide`, `quick`, `filter`, `find` or `symbols`. Opening the palette starts no scan. Choosing an action goes through the usual folder checks and prompts. In the reader, try `search`, `line` or `help`. Indexed files add reading levels and file symbols. Select a function for context, insights, call paths and folding. Local definition and incoming caller actions require resolved links. Isolated functions and pinned files have smaller action lists.

Ctrl+K leaves existing prompts, help and other overlays alone. Only built-in shortcuts can run. Filter text is never executed or saved. All original shortcuts remain available if the terminal intercepts Ctrl+K.

## Keyboard help

Press `?` in the file reader, isolated function, folder browser, Reading guide, pinned list, function context, source insights, call paths or callers list. Help groups shortcuts for the current view. Function controls appear when the reader has a syntax index. A file opened from the browser shows how to get back to the folder.

Scroll help with ↑/↓ or `k`/`j`. Page Up and Page Down (or `b` and Space) move a page. Home and End (or `g` and `G`) go to the first and last pages. Text wraps on narrow screens. Escape or `?` closes help and restores the previous view, including search, folds and selection. While typing a search or filtering symbols, entries or pins, `?` stays literal. The line prompt still accepts digits only.

While help is open, `q` keeps the underlying view’s behavior. It quits from a direct file or folder, returns from a browser file or pins to the folder, and closes a call list. `Q`, Ctrl-C and Ctrl-D quit from help.

## Browsing a folder

Pass a directory in an interactive Unix terminal to list its immediate children, folders first. Select with ↑/↓ or `k`/`j`. Page and first/last controls work as in the reader.

| Keys | Action |
| --- | --- |
| i | Reading guide for the chosen root |
| Ctrl+T | Workspace Symbols across the chosen root. Enter searches, then Enter jumps to a declaration |
| Ctrl+F | Find in Files across the chosen root. Enter searches, then Enter opens a match |
| Ctrl+P | Quick Open by path across the chosen root from any folder |
| / | Filter folder names or pinned paths. ↑/↓ select, Enter opens, Escape cancels |
| Enter, → or l | Enter a directory or inspect a file |
| ←, h, Backspace or Escape | Return to the parent, stopping at the chosen root |
| p | Toggle a pin on the selected file. A leading `*` marks a pin |
| P | Show pinned files from any folder, or close the list |
| r | Reload the current listing and keep the selected name if available |
| q | Return from a file to its folder selection, or quit from a folder |
| Q | Quit from the folder, pinned list or reader outside prompts |

Filtering matches literal substrings of immediate entry names or root-relative pin paths, including `/` separators. It uses Unicode lowercase without accent or normalization matching. Each edit selects the first match. Type up to 256 UTF-8 bytes, including spaces and shortcut letters. Backspace removes one grapheme. Page Up, Page Down, Home and End also work. Enter with no matches stays in the prompt. Escape restores the prior selection and scroll position. A successful open clears the filter. A failed open keeps it editable.

Filtering uses only the current snapshot, including any listing limits. It never scans descendants or refreshes entries. Escape then `r` refreshes a folder. Opening a filtered result runs the same identity and exclusion checks as opening directly.

Ordinary browsing lists only the chosen directory and folders you enter. The browser remembers each parent selection and scroll position. Listings are snapshots. Use `r` after external changes. A failed open keeps the listing usable. A directory argument in plain mode, with redirected input or output, or on a non-Unix platform reports an error.

Folder browsing anchors access to the starting directory identity and opens each component with no-follow checks. It skips symlinks, multiply linked files, special files, non-UTF-8 names, dot entries and common generated folders such as `target`, `node_modules`, `dist`, `build` and `coverage`. On macOS the standard /tmp, /var and /etc aliases map to their physical locations under /private. Selected file identities and ignore rules are rechecked before displaying text. The browser does not provide a sandbox against concurrent filesystem mutation or mounted filesystems.

The `ignore` crate matches local `.gitignore` then `.ignore` patterns in each directory, even outside repositories. Deeper matches take precedence. Rules outside the root, global Git configuration and repository exclude files are skipped. Unsafe or unreadable rule files and rule compilation errors prevent opening that directory. The active path allows at most 64 KiB of rules, 1,024 lines and 4 KiB per line. Listings stop at 1,024 visible entries or 8,192 inspected directory records and indicate truncation. Descent stops at 32 levels. Ordinary listings stay within one directory. There is no file watching.

### Resume reading in a folder

Press `q` to return to the folder. Reopening the same unchanged file through the browser, a pin, the Reading guide or Quick Open restores the reading level and physical source line. A hidden line is revealed even in Outline. Files without an index resume at the saved line. Leaving an isolated function this way keeps its current line and the surrounding reader’s level. Folds, isolation, search queries, highlights, pan and jump history start fresh. Find in Files and Workspace Symbols always open at the selected match.

The session remembers the 32 most recently viewed files and evicts the least recently used first. Each open still checks the route, identities and current exclusions and reads fresh bytes. A different file or directory identity, byte length or content fingerprint resets the position. The fingerprint covers the displayed snapshot, including any successful reload. It uses a session-keyed 64-bit hash, so a collision is possible. It only affects navigation.

Each entry keeps the route, file identity, length, fingerprint, position and one open descriptor to prevent file identity reuse. A deleted file can occupy disk space until eviction or exit. The resume list retains no source text or query and writes nothing to disk. Quitting clears it. Direct file arguments and plain output do not use it.

### Quick Open

Press Ctrl+P from a folder outside prompts to collect a fresh, temporary list of root-relative file paths. Type a path substring using the same filter controls as above, including `/` for a directory separator. Use ↑/↓ to select and Enter to open. Escape cancels. Both cancellation and `q` from the opened file restore the original folder, selection and scroll position. Reopen Quick Open to refresh the list.

The scan visits folders breadth first and sorts results by path. It reads directory metadata and local ignore rules only. It skips links and applies the same exclusions and per-directory limits as browsing. Enter rechecks the root, parent and file identities and current rules before reading. Binary and oversized files can appear in results and fail on open. Identity checks use device and inode numbers, so the snapshot cannot detect inode reuse after deletion.

Each invocation allows 256 directories including the root, 32,768 directory records, 4,096 file paths and 512 KiB of combined UTF-8 path text. The 500 ms deadline is cooperative. Filesystem operations and rule processing can run longer. A limit or an unreadable subfolder marks the list `Partial` (`!` on very small screens). There is no background scan or saved index.

### Reading guide

Press `i` in any folder outside prompts to scan the chosen root once with the Quick Open limits and exclusions above. Ordinary folder navigation stays lazy. Use ↑/↓ or `k`/`j` to select, Enter to read, and Escape, `i` or `q` to dismiss. Dismissing the guide or pressing `q` in the opened file restores the original folder, selection and scroll position.

Up to three filename hints suggest a root README, a possible entry point (such as `main.rs` or `index.ts`) and a named feature (such as `router.py`) or a test. Generated, example and fixture paths are filtered. Names alone cannot confirm program behavior or recent changes. The guide runs no project code, consults no Git history, loads no remote assets and saves nothing.

Only a selected root `README.md`, `README.txt` or `README` (case insensitive, in that order) can supply an introduction. The guide reads up to 64 KiB of UTF-8 text, inspecting the first 8 KiB and 64 lines for a plain opening paragraph of at most 180 characters. It skips common headers, badges and fences, rejects controls and complex markup, and clips the result to one row when space permits. This filter can omit valid prose and cannot guarantee redaction. Other suggestions supply paths only.

`Partial` (or `!`) flags scan limits, failed verification, README read failures or an exhausted introduction scan. The guide holds up to three file descriptors while displayed to guard against identity reuse. Enter rechecks the route, identities and current exclusions and reads fresh contents. In-place edits can appear. Replaced or newly excluded files fail to open. Dismiss and reopen to refresh.

### Find in Files

From any folder outside prompts, press Ctrl+F, type a nonempty literal and press Enter to search the selected root. Matching is case-sensitive and accepts up to 256 UTF-8 bytes. Spaces and punctuation are literal. Backspace removes a grapheme or clears the excess character at the byte limit. Typing or editing discards previous results and never starts a scan.

Results show the relative path, one-based line and a clipped excerpt for the first match on each line, sorted by path then line. Lines use the reader’s LF and CRLF boundaries. Use ↑/↓, Page Up/Down or Home/End to select. Enter rereads the selected file, rechecks the current rules, root, directory and file identities, and requires the same first literal match at the same line and byte offset. Unrelated edits may be visible. A stale result leaves the prompt open. Edit the query or reopen Ctrl+F to search again.

The reader reveals the hit even in a collapsed preview. Use `n` and `N` for further matches in the opened file. Escape from the prompt or `q` from the reader restores the original folder selection and scroll position.

The search shares Quick Open’s traversal and exclusions. It attempts at most 1,024 files, up to 512 KiB each and 16 MiB total, and returns at most 128 matching lines. Invalid UTF-8, NUL bytes, oversized or unreadable files and limits mark the search `Partial` (`!` on very small screens). The two-second budget includes traversal and is cooperative. A slow filesystem operation can delay input until the scan returns. Only the result list retains excerpts and one open descriptor per matching file to prevent inode reuse while selecting. No query, results or index are written to disk.

### Workspace Symbols

Press Ctrl+T in any folder outside prompts. Type a nonempty, case-sensitive part of a function or method name (up to 256 UTF-8 bytes), then press Enter. For example, search for `Session` to find `validateSession`. Only Enter starts a scan. Editing the query discards the previous results.

The search follows Quick Open’s root, ignore rules and link checks. It parses eligible JavaScript, TypeScript, Python and Rust files containing the literal query with the reader’s Tree-sitter index. The same declaration rules apply as in `@`. Each result shows the relative path, one-based identifier line and full name, clipped to fit. Duplicate names remain separate in path and source order. Comments, string contents and calls alone cannot produce hits. No source is executed.

Use ↑/↓, Page Up/Down or Home/End to select. Enter rechecks the root, directory and file identities and exclusions, then compares the entire reread file with the searched bytes. Any change, even outside the declaration, requires a fresh search. A successful jump reveals the identifier, including a Python `def` below decorators. Use `n` and `N` to find the full name as text. Escape cancels the prompt or results. Pressing `q` from the reader restores the starting folder and selection.

The search attempts up to 512 supported files, 256 KiB each and 8 MiB total, with at most 128 results. The two-second cooperative deadline includes traversal and the existing per-file parsing limits still apply. Slow filesystem operations can delay input. A traversal limit, skipped read, incomplete parse or result overflow marks the list `Partial` (`!` in very small windows). While selecting, each matching file has one in-memory snapshot and one open descriptor to guard against inode reuse. Editing, canceling or opening releases the result list. No background scan or persistent index is created.

### Session pins

Press `p` on a file, then `P` from any folder to see root-relative paths in pin order. Use the usual movement keys and Enter to inspect a pin. Press `q` in the reader to return to the folder and selection you came from. In the list, `p` removes the selected pin, and `P`, Escape, `q` or the parent keys dismiss the list. The list remembers its own selection.

Pins last only until exit. The browser keeps up to 64 paths, their directory identities and one open file descriptor per pin to prevent file identity reuse. An unlinked file can therefore occupy disk space until unpinned or until exit. No file text is cached in pins or written to disk. Pinning checks access without reading source content. Text and size checks run when opening.

Every open starts at the chosen root, rechecks the route, file identity and current exclusions, and reads fresh bytes. In-place edits are visible. Missing, replaced, linked or newly excluded files fail to open and stay listed for removal. After a replacement, remove the old pin, refresh the folder with `r` and pin the new file explicitly.

### Optional root exclusions

To hide additional paths, supply a `.glimpseignore` in the selected folder. Glimpse never creates or edits it. Nested copies have no effect. Each pattern excludes matches and an excluded directory blocks its entire subtree. Deeper exceptions cannot restore a match. All existing filters still apply.

```text
# Root directory only
/drafts/
*.scratch
src/**/local?.ts
```

A leading `/` anchors a pattern to the root. A trailing `/` selects directories. Names without a path match at any depth. Blank lines and lines starting with `#` are ignored. An unescaped leading `!` invalidates the file. Use `\!` or `\#` for literal leading characters.

Use UTF-8 with LF or CRLF and an optional BOM. The file has a separate 64 KiB budget, up to 1,024 lines including comments and blanks, and at most 4,096 bytes per line excluding line endings. Linked, nonregular, unreadable, oversized or malformed files (including NUL, bare CR and pattern compilation errors) block folder access until corrected.

The terminal uses the `ignore` crate with strict bracket parsing and case-insensitive matching on macOS for these exclusions. Unicode wildcards and brace syntax can differ from the desktop matcher. Use `r` to refresh a cached listing. Entering a folder or opening a file rechecks the rules. Changes do not close an existing view or affect direct file arguments.

## File controls

| Keys | Action |
| --- | --- |
| r | Reload the active file from disk |
| 1 / 2 / 3 / 4 | Outline / Signatures / Preview / Source |
| `-` / `+` (or `=`) | Show fewer / more body lines in Preview (1–5) |
| f | Fold or unfold the selected function |
| z | Read the selected function in isolation. Press z or Escape to return |
| [ / ] | Previous / next symbol, without wrapping |
| `@` | Filter symbols in the current file and jump to a declaration |
| s | Show local source insights for the selected function |
| i | Show function context, resolved local calls and syntax sites |
| t | Show outgoing local call paths up to two hops |
| c | List incoming local calls to the selected function |
| d | Follow a unique direct local call |
| `:` then digits then Enter | Go to a one-based source line, even if hidden |
| u or Backspace | Go back through recorded jumps |
| U | Go forward after going back |
| ↑ ↓ or k j | Move one visible row |
| ← → or h l | Pan eight display cells |
| 0 | Return to the left edge |
| Page Up / Page Down or b / Space | Move one page |
| Home / End or g / G | First / last visible row |
| / then text then Enter | Find a literal, case-sensitive match starting at the current line |
| n / N | Next / previous matching line, wrapping around |
| Escape | Cancel the symbol picker, line prompt or pending query, or clear a completed search |
| q or Q | Return to the folder with q when applicable. Otherwise quit |
| Ctrl-C or Ctrl-D | Quit even during a prompt |

Press `r` in the reader to check the active file once. Unchanged text keeps the current view. Changed text rebuilds syntax, highlighting and folds, clears manual folds, search, horizontal pan and jump history, and keeps the physical line number and reading level where possible. If the file shrank, focus moves to the last available line. Insertions above the selection can change which code is on that line. Unsupported or incomplete syntax uses the source view.

Reload accepts in-place changes only. The reader holds the original descriptor while reading. Returning to a folder transfers it to the bounded resume list. Folder and pin reloads retrace the original route from the selected root and reapply all current rules. Direct reloads also reject symlinks along the supplied path and multiply linked files, even if the initial direct open succeeded. The standard macOS aliases described above remain supported. Missing, replaced, linked, excluded, oversized or invalid files leave the previous snapshot visible with an error. If another editor saves by replacing the file, reopen it explicitly. Refresh the folder listing or renew a stale pin first when needed.

Type `:42` and press Enter to reveal source line 42 at the current density. The number counts physical lines, including blank lines, with no extra line after a final newline. Backspace edits and Escape cancels without moving. Use up to eight ASCII digits. Empty, zero and out-of-range numbers keep the prompt open for correction. For a non-digit or excess digit, Backspace clears the `!` error before you continue. The prompt only accepts line numbers and never executes commands.

Line jumps work in every interactive file, including unstructured text. Only the destination fold opens.

### Back and forward

Press `u` or Backspace to go back and uppercase `U` to go forward. Ctrl+K offers **Go back after jump** and **Go forward after jump** when available. Try `1`, `d`, `u`, `U` from the first function in `session.ts`. Back reveals the exact call on line 3 and Forward revisits the definition on line 6.

The reader remembers the position you leave, including the selected line, call or match column, horizontal pan and viewport offset where space permits. History uses the current reading level and search query. Returning to a hidden source site reveals it while leaving unrelated folds alone. In isolated functions both directions are suspended until you return. In text prompts `U` stays input and Backspace edits.

Both directions share a limit of 64 positions. A successful new jump from `:`, `@`, `d`, callers, context, insights or call paths clears the forward list. Scrolling, stepping between symbols with `[` or `]`, searching and canceling prompts leave it intact. Reloading unchanged text or a failed reload keeps history. A changed reload or leaving the file clears both directions, including when you later resume a file from the folder browser.

The current line uses reverse video. Other matching lines appear in yellow or underlined with `NO_COLOR`. Search moves between lines and reveals the first occurrence on each line. It uses the original text, without case folding or Unicode normalization. The viewport resizes with the terminal. Long lines pan horizontally. Width calculations respect grapheme boundaries, but font and emulator choices can affect emoji width.

## Reading JavaScript, TypeScript, Python and Rust

Interactive Unix sessions use Tree-sitter to parse each snapshot once. Outline, Signatures, Preview and Source use the same one-based, inclusive line ranges.

- JavaScript and TypeScript (`.js`, `.jsx`, `.mjs`, `.cjs`, `.ts`, `.tsx`, `.mts`, `.cts`) show top-level named functions, generators and single `const` bindings to arrow functions or function expressions. Ranges include the export.
- Python and stubs (`.py`, `.pyi`) show top-level named `def` and `async def` functions. Decorated functions start at the first decorator. Signatures include decorators, parameters and return annotations through the header colon. Methods, conditional declarations and nested definitions have no separate outline entries. Reading a file never runs Python or imports any module.
- Rust (`.rs`) shows named free functions, methods and associated functions in inherent and trait `impl` blocks, including inside inline modules. Ranges start at the function item (including visibility and modifiers) and end at the closing brace. Separate attributes and doc comments stay outside the fold. Signatures include generics and `where` clauses. Nested local functions, trait declarations and macro-generated items have no separate entries.

Signatures hides the body. Preview opens by default with three representative body lines per function, plus the signature and surrounding source. Source shows every line outside manual folds.

In level 3, press `-` to show fewer lines or `+` (also `=`) to show more. The title shows the current limit. At 1, Preview shows the first statement. At 2–5 it shows the first one to four statement starts and the last statement start. The default of 3 keeps the first two and the last. Short bodies and statements sharing a line can produce fewer rows. The reader reuses the syntax index without reparsing.

Adjusting the limit keeps manual folds and expansions intact. The current line or search hit can appear as an extra row so you keep your place. The limit follows you across files, resumed positions and reloads until quit. It writes no preferences. Other reading levels, isolated functions and plain output are unchanged.

Try the Python example above. Press `1` to see `fetch` on lines 1–9, `format_label` on 11–12 and `outer` on 18–21. Use `]` and `[` to jump between functions. Press `4` then `f` to fold a function, and press `f` again to expand it.

For Rust, run `cargo run --locked -- tests/fixtures/reader.rs` from `apps/terminal`. Press `1` to see `twice` on lines 1–3 and `café` on 8–13. Type `@CAFÉ` and press Enter to jump to the method. Use `2` for its signature, `3` for a preview and `4` then `f` to fold it. Methods with identical names have separate line numbers. Rust navigation uses syntax alone. It does not expand macros, evaluate conditional compilation or load other modules. Context links explicit returns and postfix `.await` to their source lines. In this fixture the call inside the method stays unresolved.

### Syntax colors

Interactive source rows use the terminal palette for keywords, literals, comments and selected types. The current row and search matches take priority. Generated signatures, outline entries and fold labels stay uncolored. A valid file can have colors even without outline symbols. Nested expressions inside a highlighted string share the string color.

Set a nonempty `NO_COLOR` value to skip highlighting and disable foreground colors throughout the terminal client. Reverse video still marks the current row. For example, run `NO_COLOR=1 cargo run --locked -- tests/fixtures/reader.py` from `apps/terminal`. Plain output never includes styling.

The reader uses the highlight queries bundled with the grammar crates below, combining the JavaScript and TypeScript queries for TS and TSX. Queries compile once per grammar per process. Matching reuses the parsed tree and has a cooperative 75 ms budget after compilation, a 256 in-progress match limit and a 16,384 capture cap. A failed or over-budget query discards all colors for that snapshot and preserves navigation. The viewer caches only the resulting byte ranges and styles for highlighting, then clips and escapes whole graphemes on each redraw.

### Symbol picker

Press `@` and type part of a name. Matches appear in source order with their one-based starting lines, so duplicate names remain separate. Filtering compares lowercase substrings without Unicode normalization. Backspace removes one grapheme. The filter accepts up to 256 UTF-8 bytes. While filtering, letters including `q` are text.

Move with ↑/↓, Page Up/Down or Home/End. Enter reveals the selected symbol’s first source line, including a leading decorator or export, and opens its fold if needed. Press `u` to return. Escape closes the picker without changing the view, source search or jump history. With no matches, Enter leaves the filter open. Files without recognized symbols show a notice.

### Manual folds

Press `f` on a function heading or any visible line in its body. In Preview and Source this collapses the function to a row such as `▸ L6–13  validateSession`. The marker gives the inclusive source range. Press `f` again to show the entire function. In Outline and Signatures the first press on a compact heading expands it. Toggling from inside a function moves selection to its declaration. Scrolling skips hidden lines.

Manual closures survive level changes. Expanded functions return to the chosen density when the level changes, keeping a focused body line or search hit visible. Search, symbol jumps, following definitions and returning to calls open just the destination fold. Returning to the folder drops the file’s folds, query and jump history. Unchanged files resume at their previous level and line. Folding applies to the functions and methods recognized above. Plain output and fallback source views are unchanged.

### Isolated reading

Press `z` on an indexed function or method, including a folded heading. The reader shows the full declaration with original line numbers. On shared lines, display and search exclude surrounding code, including inline Rust `impl` braces. Leading spaces and tabs on a dedicated declaration line retain their display width. Search starts at the first byte of the parsed declaration. For example, in `session.ts`, press `]` then `z` to read only `validateSession` on lines 6–13. Files without an index and lines outside a recognized function show a notice.

Scroll and pan as usual. Home and End stay inside the function. Use `/` and Enter for a fresh literal search. The `n` and `N` keys wrap within this function. While typing, `z`, `q` and `?` are text and Escape cancels the prompt. Press `?` outside the prompt for isolation help.

Press `z` or Escape outside prompts and help to restore the original selection, reading level, folds, viewport, search and jump history. A resized terminal adjusts the viewport to keep the selection visible. Reload, line and symbol jumps, calls, folding and level changes are unavailable until you return. The usual quit keys still work, including `q` to return to the folder when applicable.

### Local source insights

Press `s` on an indexed JavaScript, TypeScript, Python or Rust function to inspect its source. Try `requireAuth` in `session.ts` at level 1. The guard on line 2 returns when `!cookie` holds, skipping the call to `validateSession` on line 3. Select the strength with ↓ and press Enter to reveal the call. Use `u` or Backspace to return. Escape, `s` or `q` closes the list without moving. The `i` context and `t` call tree remain separate.

- **Behavior** links to a single guard exit (`return`, `throw` or `raise`), a simple returned value, or the first of two consecutive awaits. Guards require a simple test, one exit and no alternative branch.
- **Strength** links to a bare named call in the very next statement after a return guard. It describes which call the return skips. The name is taken from the call site without resolving its runtime binding.
- **Tradeoff** links to the second await when consecutive statements in an async function directly await named calls. Waiting in sequence can add latency. The reader makes no claim about independence, actual duration or whether parallelism would be safe.

The reader reuses the active snapshot’s Tree-sitter tree and keyword evidence on demand. It inspects only a supported prefix of the function body, stopping at an unsupported statement or unconditional exit. Direct calls may be standalone, simple bindings or return values, with simple identifier or scalar arguments. Rust postfix `.await` and a trailing `?` are supported. Nested scopes, indirect calls, promises already stored in variables, Python stubs and malformed input do not supply findings.

At most four rows describe one guard and one await pair. A body over 8 KiB, 2,048 syntax nodes or 64 direct named children, or truncated keyword evidence, yields no findings. Names and conditions are limited to 48 UTF-8 bytes. An empty list indicates no supported findings. Analysis runs locally without executing code, contacting a service or saving results.

### Two-hop call paths

Press `t` on an indexed function heading, folded row or body line. The text tree shows outgoing calls in the current file, followed under each branch by calls made by that callee. In `session.ts`, start on `requireAuth` and press `1` then `t`. The tree links `validateSession` at line 3 and its call to `readCache` at line 7.

Select with ↑/↓, `k`/`j`, Page Up/Down or Home/End. Each row shows the one-based call line and character column, callee and escaped source preview. Separate occurrences on the same line have their own rows. Enter reveals the exact call site, including a hidden line. Press `u` or Backspace in the reader to return. Escape, `t` or `q` closes the tree without moving or changing the search. Press `?` for help.

The tree uses only existing same-file syntax links in JavaScript, TypeScript, Python and Rust. It describes no runtime order or inferred calls. Direct sites take priority, then second-hop sites in branch order. Each declaration expands at most once. A `shared` link revisits a declaration. A `cycle` link closes a loop among the included links, including self-recursion. Both remain selectable.

- `Partial` indicates an unresolved call in an expanded function or an unavailable Rust link pass. Only resolved sites appear. The language restrictions below still apply, so even an unmarked tree can omit unsupported constructs.
- `Truncated` indicates that a link was omitted to stay within eight distinct declarations including the root, or twelve call sites. The tree always stops at two hops.

### Function context and local calls

Open the `session.ts` example above. Press `1` then `d` twice to follow `requireAuth` → `validateSession` → `readCache`. Press `u` twice to reveal the original calls on lines 7 and 3. Search also reveals hidden source lines.

Press `i` on a function heading, folded row or body line to open its read-only context. The header shows the inclusive source range and indexed signature. Resolved calls appear first in source order. `in` names the caller, `out` names the callee and `self` marks a recursive site once. The location is the call site in each case. For example, `validateSession` in `session.ts` has an incoming call from `requireAuth` on line 3 and an outgoing call to `readCache` on line 7.

Even when no calls resolve, context lists up to 32 explicit syntax sites per indexed function in source order. Each row points to the keyword at a one-based line and character column. JavaScript and TypeScript show `return`, `throw` and `await`. Python shows `return`, `raise` and `await`. Rust shows `return` and `.await`. The `guard` label marks a return alone in an `if` branch without an alternative. For example, `validateSession` has guards on lines 8, 9 and 11. The header shows `[syntax limited]` when more sites exist.

The viewer reuses the parsed function body and indexing budget. It skips nested functions, closures, classes, macros, Rust async blocks, Python comprehensions and stubs, comments and strings including template interpolation. It makes no prediction about execution, implicit returns or error propagation.

Use ↑/↓ or `k`/`j` to select a site, Enter to reveal it and `u` or Backspace to return. Escape, `i` or `q` closes context without moving or changing the search. The view uses the existing same-file syntax index. If neither calls nor syntax sites are available, the signature and range remain visible and Enter does nothing. A lack of resolved calls does not establish that a function is unused.

Press `c` on a function heading, folded row or body line to see its incoming calls. For example, select `validateSession` and press `c` to see `requireAuth` on line 3. Each row shows the one-based line and character column, caller name and a source preview. Two calls on one line have separate entries. The list uses only calls already resolved to the selected function and attributed to a top-level caller in this file. Unresolved sites and calls without an indexed owner are omitted.

Use ↑/↓ or `k`/`j` to select a site. Page Up, Page Down, Home and End also work. Enter reveals the call, opening only its destination fold. Press `u` or Backspace to return to the original selection. Escape, `q` or `c` cancels the list without moving the reader or changing folds.

For `d`, the viewer checks the current line for a single call. On a declaration with no call on that line, it checks for a single call owned by the function. Resolution requires a unique same-file declaration. Member calls, imports and ambiguous sites are unsupported. Shadowing, other uses of a name and dynamic constructs can suppress valid jumps. There is no type checker or cross-file resolution.

Rust links a bare call such as `twice(x)` in a file-level free function body to a unique free function in the same file. Try this in a local `.rs` file.

```rust
fn run(x: i32) -> i32 {
    twice(x)
}
fn twice(x: i32) -> i32 {
    x * 2
}
```

From `run`, press `1` then `i` to see the outgoing site on line 2. Enter reveals it. Press `d` to follow the definition on line 4 and `c` to see its caller. Enter jumps to the call, and `u` returns to the definition. Recursion is listed once per site.

Rust skips methods, associated functions, nested functions, inline modules, closures and separate async or const blocks as callers. Qualified paths, method calls, parenthesized callees and explicit turbofish calls have no targets. Unresolved calls in the body still count when checking whether `d` has a single possible site. A potential binding or other non-call use of a target name anywhere in the file can suppress links to it, even in an unrelated scope.

The Rust link pass conservatively skips the entire file for imports, foreign declarations, explicit attributes (including `cfg`), macro definitions or invocations, duplicate top-level function names, raw or non-ASCII identifiers, and unsupported top-level syntax or parameters. This can hide valid calls. The pass shares the existing parse and deadline. If it fails or exceeds 4,096 call sites, the reader keeps the already indexed symbols and syntax evidence. Links describe syntax only. No Rust compiler, external resolver or code execution is involved.

Python definition jumps consider direct calls in top-level function bodies with a unique undecorated target in the same `.py` file. Stubs provide structural navigation only. Wildcard imports, dynamic namespace access and non-ASCII identifiers disable Python call resolution conservatively. Python can normalize different identifier spellings to the same name. These restrictions leave symbol jumps and folding available. A jump indicates a syntax match, with no guarantee of the runtime binding.

Unsupported files, detected syntax errors, overlapping declaration lines, missing symbols and exceeded budgets fall back to numbered source with scrolling, line jumps and search. Parsing has a 256 KiB input cap and a cooperative 150 ms budget including indexing. Indexing allows up to 65,536 syntax nodes, depth 96, 1,024 symbols and 4,096 calls. Plain output always bypasses parsing.

## Input and output

The viewer reads a snapshot of a regular file at open and on explicit reload. A direct file argument resolves links to the selected target. Folder browsing uses the stricter checks above. The [shared reader](../../crates/core/README.md) accepts UTF-8 without NUL up to 16 MiB. There is no editing, file watching, persistence or connection to a live desktop buffer.

Interactive mode needs an ANSI-compatible Unix terminal on both standard input and standard output. Other platforms, redirected streams, `TERM=dumb` and `--plain` use plain output. That mode writes one numbered row per source line to stdout with no terminal commands. LF and CRLF become row breaks. A final newline adds no extra row. An empty file produces no plain rows. Errors go to stderr with a nonzero exit status. Tabs display as four spaces. Source text, paths and queries have control characters and directional overrides escaped before display.

The Unix client saves the terminal settings, enters the alternate screen and restores the settings, cursor and screen on normal exit, handled termination signals and error returns. Forced process termination such as SIGKILL cannot run cleanup.

## Verification

Run these from this directory with dependencies cached. The Python 3 check runs the built binary on a disposable Unix pseudo-terminal and verifies command palette filtering and dispatch, contextual help, scrolling and dismissal, function context, source insights, two-hop call paths and call-site jumps, symbol filtering and jumps, syntax colors, `NO_COLOR`, folder traversal, Reading guide, Quick Open, Find in Files, Workspace Symbols, session resume across folders, pins and Quick Open, folder and pin filtering, pinning, direct and scoped reloads, root exclusions, selection restoration, failed opens, manual folds, isolated function reading and search, file switching, Python and stub views, Rust functions, impl methods and direct free-function calls, Preview line counts across files and reloads, density changes, caller selection and cancellation, local jumps, back and forward navigation, line entry and cancellation, folded returns, scrolling, search, resize, control escaping, unchanged bytes and terminal restoration.

```sh
cargo fmt --check
cargo test --locked --offline
cargo clippy --locked --offline --all-targets -- -D warnings
cargo build --locked --offline
python3 tests/terminal.py target/debug/glimpse-terminal
```

The PTY suite uses nonblocking reads and writes with four-second deadlines and a 90-second supervisor for the full run. It checks terminal restoration with unread folding output and exercises cleanup with a disposable child that ignores SIGTERM. If the worker stalls, the supervisor stops its isolated test process group. A timeout fails the run.

## Dependencies

This client uses the repository’s [MIT license](../../LICENSE). Third-party packages come from crates.io. See `Cargo.lock` for the full resolution.

| Direct dependency | Purpose | License options |
| --- | --- | --- |
| [ignore 0.4.35](https://github.com/BurntSushi/ripgrep/tree/master/crates/ignore) | Local ignore patterns for Unix folders | Unlicense or MIT |
| [rustix 1.1.6](https://github.com/bytecodealliance/rustix) | Unix file handles, terminal attributes and size | Apache-2.0 with LLVM exception, Apache-2.0 or MIT |
| [signal-hook 0.3.18](https://github.com/vorner/signal-hook) | Unix termination flags | Apache-2.0 or MIT |
| [unicode-segmentation 1.13.3](https://github.com/unicode-rs/unicode-segmentation) | Grapheme boundaries | MIT or Apache-2.0 |
| [unicode-width 0.2.3](https://github.com/unicode-rs/unicode-width) | Display cell widths | MIT or Apache-2.0 |
| [tree-sitter 0.26.13](https://github.com/tree-sitter/tree-sitter) | Unix syntax trees | MIT |
| [tree-sitter-javascript 0.25.0](https://github.com/tree-sitter/tree-sitter-javascript) | JavaScript and JSX grammar | MIT |
| [tree-sitter-python 0.25.0](https://github.com/tree-sitter/tree-sitter-python) | Official Python grammar for source and stubs | MIT |
| [tree-sitter-rust 0.24.2](https://github.com/tree-sitter/tree-sitter-rust) | Official Rust grammar and highlight query, pinned exactly via [crates.io](https://crates.io/crates/tree-sitter-rust/0.24.2) | MIT |
| [tree-sitter-typescript 0.23.2](https://github.com/tree-sitter/tree-sitter-typescript) | TypeScript and TSX grammars | MIT |
| [serde_json 1.0.157](https://github.com/serde-rs/json) | Shared reader fixture assertions in tests | MIT or Apache-2.0 |
| [tempfile 3.27.0](https://github.com/Stebalien/tempfile) | Test fixtures only | MIT or Apache-2.0 |
