# Glimpse native desktop

Run `cargo test --locked` here. For the app, follow [the desktop commands](../README.md). The parent project owns Vite startup and frontend builds. The Tauri configuration has no command hooks.

The native picker grants access to one regular file. A successful open replaces the current grant. Cancellation and errors preserve it. Paths resolve to the selected target, including when opening a symlink. The editor accepts UTF-8 paths and UTF-8 text without NUL bytes up to 16 MiB.

Save checks the original text against the last successful open or save. It locks the file, stages the new text in the same directory, syncs it, checks disk text and file identity, then replaces the file by rename. An external program ignoring advisory locks can still race the final check. Directory write access is required. Replacement preserves permission bits but can change ownership, ACLs and extended attributes. Unix saves reject hard links and set-ID files.

## Session history

After a save changes the file successfully, Glimpse keeps the exact text it replaced. Failed saves, identical text and unsaved edits add nothing. History holds at most 20 prior versions and 32 MiB of UTF-8 text, evicting the oldest first. The current disk version is separate.

Use the exact `path` returned by `open_file`. All three commands reject any other path, including when no file is open.

| Tauri call | Result |
| --- | --- |
| `invoke("list_history", { path })` | Newest first, as `Array<{ id: string, savedAt: number, size: number }>`. The timestamp is the save that replaced the text, in Unix epoch milliseconds. Size counts UTF-8 bytes. |
| `invoke("read_history", { path, id })` | The previous text as a string. Unknown, expired or cleared IDs reject. Reading leaves the file and save baseline unchanged. |
| `invoke("clear_history", { path })` | Resolves with no value. Drops all prior versions without changing the file or editor undo stack. |

History lives in native process memory only. Canceling the picker, failing to open a file or reopening the same file at the same path preserves it. Opening another file, opening a replacement at the same path or quitting drops it. Switching back starts with empty history. There is no history file or crash recovery.

Run `cargo test --locked history` for the retention, IPC metadata and file session checks.

## Reader preferences

`invoke("load_reader_settings")` returns `{ defaultLevel: 3, fontSize: 14 }` when no preferences exist. Loading defaults creates no files. To save, use `invoke("save_reader_settings", { settings: { defaultLevel: 2, fontSize: 16 } })`. A successful save resolves with no value.

Both fields are required integers. Reading levels run from 1 through 4 and font sizes from 12 through 24, inclusive. Unknown fields are rejected. The native app stores only these two numbers in `reader-settings.json` under Tauri’s app config directory. Neither command accepts a destination path or grants filesystem access. Document contents, file paths, session history and personal details stay out of the file.

A save validates the input, writes and syncs a temporary file in the same directory, then atomically replaces the settings file. Invalid input leaves the previous settings intact. Loading rejects malformed files, files over 4 KiB and storage errors without rewriting the file. Both commands refuse symlinks at the app directory or settings file. An explicit valid save can replace malformed JSON.

Run `cargo test --locked settings` for isolated temporary-directory and input validation tests. They never use the installed app’s configuration.

## Appearance

`invoke("load_appearance")` reads `appearance.json` in Tauri’s app config directory. If absent, it returns `{ mode: "dark", dark: {}, light: {} }` without creating anything. Appearance is independent of `reader-settings.json`.

`invoke("save_appearance", { settings: { mode: "system", dark: { accent: "#A1B2C3" }, light: {} } })` replaces the whole appearance and resolves with no value. All three fields are required. Use `"dark"`, `"light"` or `"system"` for `mode`. Each palette is an object containing only overrides. Omit a key to use its built-in color. Each value must be a string containing `#` followed by exactly six ASCII hex digits, in either case.

| Palette group | Optional keys |
| --- | --- |
| Surface | `bg`, `panel`, `ink`, `dim`, `line`, `accent`, `selection` |
| Code | `keyword`, `function`, `variable`, `property`, `type`, `string`, `number`, `comment`, `operator`, `constant` |
| Diagram | `diagramBg`, `nodeBg`, `nodeLabel`, `connector`, `activePath` |

Unknown keys, nulls and invalid colors are rejected. Loading rejects duplicate JSON keys, malformed data and files over 4 KiB without rewriting them. A valid save can replace malformed data. Invalid saves leave the previous file intact.

Both preference files use the same 4 KiB storage limit and atomic replacement procedure. The store rejects redirected config directories, linked files and nonregular files. Neither appearance command accepts a path or requires a filesystem permission. Run `cargo test --locked --offline settings` for both sets of isolated tests.

## On-demand workspace navigation

These native commands are independent of the single-file picker. The frontend must handle unsaved edits before opening another document.

| Tauri call | Result |
| --- | --- |
| `invoke("open_workspace")` | Opens the native directory picker. Returns `{ name: string, id: string }` or `null` on cancel. Selection does not enumerate the tree. |
| `invoke("list_workspace", { id, relativePath: "" })` | Lists the selected root. Pass a returned directory’s `relativePath` to list just that directory. Returns `{ entries: Array<{ name: string, relativePath: string, directory: boolean }>, truncated: boolean }`. |
| `invoke("open_workspace_file", { id, relativePath })` | Returns the same `{ path: string, text: string }` as `open_file`, with the same UTF-8, size, save and session history rules. Use the returned document path for save and history. |
| `invoke("peek_workspace_file", { id, relativePath })` | Returns `{ relativePath: string, text: string }` for an eligible workspace file up to 512 KiB (524,288 bytes). The response contains only the requested relative path and the full disk text. |
| `invoke("peek_workspace_import", { id, fromPath, specifier })` | Resolves a relative JS/TS import from the active document. Returns `{ relativePath: string, text: string }` with the matched workspace-relative path and the complete disk text, subject to the same 512 KiB peek limit. |

Only the latest successful selection grants workspace access. Treat its ID as an opaque session value. A canceled or failed selection preserves the previous grant. A replaced root requires reselection. Selecting a directory, listing it or failing to open a document leaves the active file and its history alone. Nothing records the workspace on disk.

A listing returns up to 200 visible children, with directories first and names sorted within each group. It stops at an extra visible child or after examining 4,096 names if more remain. In either case `truncated` is true. The subset depends on filesystem order. There is no recursive scan, index or pagination. An eligible direct request can still open a file beyond the returned subset.

A peek uses the same root identity, path, ignore, name and link checks as a workspace open. Only UTF-8 text without NUL bytes is accepted. Oversized files reject the request without returning partial text. The ordinary editor limit remains 16 MiB. A peek reads from disk even for the active file. It leaves unsaved edits, the save grant, the last confirmed disk text and session history untouched. To edit a peeked file, open it explicitly.

Listings and direct file peeks can overlap each other and a workspace file open. Import peeks hold the document session to keep the active file stable. Concurrent operations that require the session can return a busy error. While the native folder picker is visible, the current workspace stays available and another folder picker cannot open. A new selection waits for in-flight workspace reads before replacing the grant.

On macOS, a selected root under `/tmp`, `/var` or `/etc` may resolve to the corresponding `/private` directory only when the remaining path is identical. This exception applies only to the system prefix at selection. Links within a workspace remain excluded.

### Read-only import lookup

Pass the current workspace ID, the exact absolute `path` returned for the active file as `fromPath`, and the unquoted string from a static import as `specifier`. For example, from `src/screens/home.tsx`, `../format` can resolve to `src/format.ts`. The editor identifies static import literals. Rust validates the path and resolves it without parsing the active buffer, executing code or reading package configuration.

Both source and target must pass the workspace checks. The source file must still have the active document’s identity. A leading `./` or `../` is required. Parent steps may not cross the root, even temporarily. Links and ignored directories cannot be used as shortcuts through `..`. Bare packages, absolute paths, URL schemes, encoded paths, queries and fragments are rejected.

Explicit files use `.js`, `.jsx`, `.mjs`, `.cjs`, `.ts`, `.tsx`, `.mts` or `.cts` without extension substitution. For an extensionless name, the resolver checks those eight suffixes on the name and on an optional directory’s `index`. A trailing slash requests only index candidates. No directory scan occurs. More than one match rejects the request, including a file alongside a matching directory index. Only the unique target’s contents are read. Peeking grants no save access and leaves the active buffer, conflict baseline and history untouched.

### Scope and filtering

Paths are UTF-8, slash-separated, at most 4,096 bytes and 64 components. Empty paths are valid only for root listings. Absolute paths, empty components, dot traversal, backslashes, colons, links, multiply linked files and special files are refused. The native side checks the selected directory identity and resolves each component before reading. Unix lookups use directory handles and no-follow opens. Windows checks reparse points and holds directory handles during traversal.

The same name exclusions apply to direct requests and listings. They cover common dependency, VCS, cache and build directories, dot names except `.gitignore`, `.gitattributes` and `.editorconfig`, and common secret names such as environment files, credentials, tokens and private keys. See [the name policy](src/workspace/policy.rs). Exclusions are conservative and can hide ordinary source files. They cannot identify sensitive content stored under an unrelated name.

Each request reads only local `.gitignore` files along its route, starting at the selected root. Later matches and deeper files take precedence. Rules support comments, anchored and directory-only patterns, escapes, wildcards, simple character classes, recursive `**` and `!` exceptions. Exceptions cannot reopen excluded parents or override the name policy. Linked, unreadable, malformed or over-budget rule files fail the request. The combined UTF-8 rule budget is 64 KiB per request.

This is a bounded Git-style matcher. It omits global excludes, Git metadata, tracked-file exceptions and advanced bracket syntax. It matches Unicode characters and conservatively treats exclusion patterns as case-insensitive on macOS and Windows. No Git process runs.

### Dependencies and checks

The picker uses [rfd](https://github.com/PolyMeilex/rfd), and [same-file](https://github.com/BurntSushi/same-file) checks file identity. The local rule translator uses [Rust regex](https://github.com/rust-lang/regex) for bounded pattern sets. [rustix](https://github.com/bytecodealliance/rustix) supplies Unix directory-relative operations. [winapi-util](https://github.com/BurntSushi/winapi-util) supplies Windows link counts. Versions are pinned in `Cargo.lock`.

Run `cargo test --locked --offline workspace` with cached dependencies. Tests use [tempfile](https://github.com/Stebalien/tempfile) fixtures and bypass the GUI.

Run `cargo test --locked --offline workspace::tests::peek` for isolated read-only access, conflict, path, link, ignore, content and byte-limit checks.

Run `cargo test --locked --offline workspace::tests::imports` for import resolution and authorization tests with disposable files.
