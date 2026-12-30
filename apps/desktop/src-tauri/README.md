# Glimpse native desktop

Run `cargo test --locked` here. For the app, follow [the desktop commands](../README.md). The parent project owns Vite startup and frontend builds. The Tauri configuration has no command hooks.

The native picker grants access to one regular file. A successful open replaces the current grant. Cancellation and errors preserve it. Paths resolve to the selected target, including when opening a symlink. The editor accepts UTF-8 paths and UTF-8 text without NUL bytes up to 16 MiB.

The [shared Rust reader](../../../crates/core/README.md) reads directly from the verified file handle and checks text limits for desktop and terminal. Desktop retains the handle for identity and conflict checks.

Save checks the original text against the last successful open or save. It locks the file, stages the new text in the same directory, syncs it, checks disk text and file identity, then replaces the file by rename. An external program ignoring advisory locks can still race the final check. Directory write access is required. Replacement preserves permission bits but can change ownership, ACLs and extended attributes. Unix saves reject hard links and set-ID files.

## New File

Call `invoke("create_file")` with no arguments after handling any unsaved source or note drafts. The native Save dialog chooses the destination. Cancellation returns `null`. Success creates an empty file and returns `{ path: string, text: "" }` with its absolute UTF-8 path. No prior document is required. Treat the result as a standalone source, even when the chosen folder is inside a workspace. The native workspace selection stays unchanged.

The dialog holds no session lock. Rust checks write mode before showing it and rechecks mode and session generation after selection. An intervening open, save, creation or mode change invalidates the request, including a lock followed by an unlock. Unsaved frontend changes do not advance the native generation.

Choose a new name in an existing directory. New File shares the [rfd](https://github.com/PolyMeilex/rfd) picker and [tempfile](https://github.com/Stebalien/tempfile) no-overwrite publication used by Save a Copy. Existing names, links and redirected folders are refused. Rust retains the created handle and checks that the path still names that same empty regular file before activating it. If verification fails after creation, Glimpse leaves the destination untouched to avoid deleting someone else's changes. The same concurrent directory-swap limitations as Save a Copy apply.

Cancellation and failure preserve the session. Successful creation replaces the previous save grant and starts with empty history. Use `original: ""` for the first save. The first successful change records the empty version in history. Run `cargo test --locked --offline files::create` and `cargo test --locked --offline new_file` for isolated checks with injected selections.

## Read-only source exploration

Editing is enabled when the native app starts. Call `invoke("set_source_read_only", { readOnly: true })` to enable read-only exploration and pass `false` to resume editing. The returned boolean is the confirmed mode. Call `invoke("get_source_read_only")` after a WebView reload to recover it. Neither command requires an open document. The mode applies across file and workspace opens in this app session and resets on quit. A busy session can reject a request. Wait for confirmation before changing the editor mode.

While enabled, `create_file`, `save_file` and `save_copy` reject source writes. Save a Copy checks before opening the picker and again after selection. Changing mode invalidates a pending copy even if editing resumes before selection. Setting the same mode again leaves the request valid. Toggling preserves the save baseline and session history. The editor should retain unsaved text and dirty-file prompts. Unlocking keeps normal conflict checks in place.

This mode prevents accidental source edits in Glimpse. It changes no filesystem permissions and leaves disk comparison, notes, Markdown export and preference storage available. Run `cargo test --locked --offline read_only` for isolated session, workspace and picker checks.

## Disk status, Compare with Disk and Save a Copy

These commands require the exact active document `path` from `open_file`, `create_file`, `open_workspace_file` or `open_workspace_caller`. None updates the editor buffer, save baseline, active handle or session history. The normal save still rejects a conflicting edit or a changed file identity.

- `invoke("check_active_disk", { path })` returns `"unchanged"` for the same file identity and exact saved bytes, `"modified"` for different bytes on that identity, or `"replaced"` for another eligible file even with identical bytes. An absent path returns `"missing"`. Unsafe, unreadable, unstable or unsupported snapshots return `"unavailable"` under the same read limits as Compare with Disk. Each explicit check reads at most 16 MiB plus one overflow byte and compares outside the session lock. Busy, stale and unauthorized requests reject. Checking status never watches, reloads or writes the file.
- `invoke("read_active_disk", { path })` returns the current disk text as a string, including original line endings. This allows in-place edits and regular files replaced by another editor at the same path. Missing files, linked files, redirected directories, nonregular files, invalid UTF-8, NUL bytes and files larger than 16 MiB reject the request. Rust rechecks the current handle identity, byte count and modification time. This is a snapshot. A concurrent writer can change it afterward or evade the checks if size and timestamps stay the same.
- `invoke("save_copy", { path, text })` writes the supplied buffer snapshot to a new file chosen in the native Save dialog. It resolves to `true` after publication or `false` on cancellation. All other failures reject. The same 16 MiB and text limits apply. Recovery works when the original is missing or unreadable because copying does not read it. Choose a different filename. The copy does not become active.

The dialog holds no session lock. A successful open, reopen, normal save or source mode change during selection invalidates the pending copy. Edits made only in the frontend after invocation are outside that check. The destination must be in an existing folder and cannot be supplied by IPC. Copy and Notes export share same-directory staging, sync, directory checks and no-clobber publication. Even if the system dialog offers replacement, an existing destination is refused. These path checks cannot exclude every race with a process maliciously swapping parent directories.

Run `cargo test --locked --offline files::disk` and `cargo test --locked --offline export` for isolated fixtures and injected dialog selections. The commands reuse the shared reader, [same-file](https://github.com/BurntSushi/same-file), [rfd](https://github.com/PolyMeilex/rfd) and [tempfile](https://github.com/Stebalien/tempfile). No additional filesystem capabilities or dependencies are required.

## Reload after Compare with Disk

Only call `invoke("reload_active_file", { path, original, reviewed, workspaceId, relativePath })` after the user reviews Compare with Disk and confirms replacing the buffer. Handle unsaved edits and drafts in the frontend first. Success returns `{ path: string, text: string }`. Use it as the new buffer and save baseline. On rejection keep the current buffer and compare again.

- Supply the exact active absolute `path`, the last opened, saved or reloaded text as `original`, and the exact disk snapshot shown by Compare as `reviewed`. Preserve BOMs and all line endings.
- For a workspace open, pass the original workspace ID and relative path. Rust checks that pair against the active session and revalidates the current grant, root identity, resolved path, links and exclusions before and after reading. Reselecting a folder invalidates the old grant. For a direct open or New File, pass `null` for both fields even inside a selected folder.
- Reload reads a fresh snapshot under the same 16 MiB text and stability checks as Compare. Only an exact byte match with `reviewed` can become active. A regular replacement with those bytes is accepted as an explicit reopen, including when replacement occurred after comparison. The new handle becomes the save grant. Same-identity reloads retain session history and a different identity clears it. Reload adds no history entry, preserves read-only mode and never writes to disk.

The contract compares text and scope. It carries no review token or generation, so it cannot distinguish identical snapshots across repeated opens or verify that the user saw the review. External writers can still change the file after verification. A later save runs the usual conflict checks. Run `cargo test --locked --offline reload` for disposable fixtures.

## Session history

After a save changes the file successfully, Glimpse keeps the exact text it replaced. Failed saves, identical text and unsaved edits add nothing. History holds at most 20 prior versions and 32 MiB of UTF-8 text, evicting the oldest first. The current disk version is separate.

Use the exact `path` returned when opening or creating the file. All three commands reject any other path, including when no file is open.

| Tauri call | Result |
| --- | --- |
| `invoke("list_history", { path })` | Newest first, as `Array<{ id: string, savedAt: number, size: number }>`. The timestamp is the save that replaced the text, in Unix epoch milliseconds. Size counts UTF-8 bytes. |
| `invoke("read_history", { path, id })` | The previous text as a string. Unknown, expired or cleared IDs reject. Reading leaves the file and save baseline unchanged. |
| `invoke("clear_history", { path })` | Resolves with no value. Drops all prior versions without changing the file or editor undo stack. |

Session history lives in native process memory only. Canceling the picker, failing to open a file or reopening the same file at the same path preserves it. Opening another file, opening a replacement at the same path or quitting drops it. Switching back starts with empty history. Session history does not persist or provide crash recovery.

Run `cargo test --locked history` for the retention, IPC metadata and file session checks.

## Durable local revisions

Save a revision explicitly to keep a complete text snapshot across file switches and restarts. Opening, editing, saving source or quitting never adds a local revision. These commands work in source read-only mode and leave the source, save baseline, session history, checkpoint and recovery draft unchanged.

| Tauri call | Result |
| --- | --- |
| `invoke("list_local_revisions", { path })` | Current listing. A missing record returns an empty list and a usable revision without creating any files or directories. |
| `invoke("save_local_revision", { path, revision, text })` | Adds the supplied text as the newest entry and returns the updated listing. Empty and repeated text each count as a new entry. |
| `invoke("read_local_revision", { path, revision, id })` | Returns the exact saved string, preserving Unicode and line endings. Reading does not write anything or restore the buffer. |
| `invoke("delete_local_revision", { path, revision, id })` | Removes only the selected entry and returns the updated listing. |

The listing is `{ revision: string, entries: Array<{ id: string, savedAt: number, size: number }> }` in newest-first save order. `savedAt` is Unix epoch milliseconds and `size` counts UTF-8 bytes. Use the opaque list `revision` for every read, save and deletion. Keep the returned revision after each change. Unknown IDs and stale revisions reject. On conflict, keep the buffer, reload the list and review the selection before retrying.

**Retention.** Each file can have up to 10 entries and 2 MiB (2,097,152 bytes) of combined UTF-8 text before JSON escaping. NUL bytes are rejected. Exceeding either limit rejects the entire save. Nothing expires or is automatically evicted. Delete entries explicitly to free space. There is no aggregate limit across files.

**Scope and privacy.** Pass the exact absolute path of the active document. The source must still be the same regular file. A replacement requires reopening. Revisions follow the canonical path across normal source saves. A rename uses a different key, and reopening a reused path can expose earlier revisions. Review text before restoring it.

Tauri’s app-local data directory holds `.local-revisions-v1`, which cannot overlap the selected workspace or contain the active file. Each JSON filename uses a domain-separated SHA-256 hash of the path. Metadata contains the hashed filename, generation, IDs and timestamps. **Snapshot text is plaintext** and may contain paths or secrets. Deleting the last entry leaves an empty record with a new generation and a separate lock file. Deletion does not securely erase prior bytes.

The encoded record limit is 12 MiB plus 2,048 bytes for JSON escaping and metadata. Unix creates the directory with mode `0700` and files with `0600` subject to umask, and checks ownership and group/other permissions. Windows relies on inherited app-data permissions. Linked records and redirected directories are refused. A per-file advisory lock coordinates writers. The app syncs a same-directory temporary file and rechecks source identity and the previous revision before atomic replacement. Outside programs ignoring the lock can race the final checks.

Run `cargo test --locked --offline history::local` for isolated tests, including independent process restarts with disposable source and app data.

## Manual draft checkpoint

One optional checkpoint per active file can survive a restart. Only explicit save and clear requests write checkpoint data. Opening, editing, saving source, changing files and quitting never create, update or clear a checkpoint. Source read-only mode allows these separate draft operations. They leave the original file, active grant, conflict baseline and session history unchanged.

| Tauri call | Action |
| --- | --- |
| `invoke("load_checkpoint", { path })` | Load the current record. A missing record creates nothing. |
| `invoke("save_checkpoint", { path, revision, text })` | Replace the checkpoint with the complete supplied draft. |
| `invoke("clear_checkpoint", { path, revision })` | Remove the draft text and timestamp. Keep a generation marker so old requests stay stale. |

All three return `{ revision: string, text: string | null, savedAt: number | null }`. A missing or cleared checkpoint has two null fields. An empty string is a saved draft with a timestamp in Unix milliseconds. The limit is 2 MiB (2,097,152 UTF-8 bytes) before JSON escaping. NUL bytes are rejected. Original line endings and Unicode are preserved.

### Coordinating with the editor

Use the exact absolute path returned when opening or creating the active file. Load its opaque revision before the first write, serialize updates and keep the revision returned after every save or clear. Even saving identical text advances the revision. On conflict, retain the current buffer, reload and let the user reconcile. Discard late results if the active document changed. A load returns text for explicit review or restoration into the buffer. Applying it must respect unsaved changes and read-only mode. Normal source saving remains a separate action.

The source must still be the same regular file at the active path. Missing or replaced files require reopening before recovery. An in-place external edit keeps its identity and the usual save conflict checks still apply. Checkpoints follow the canonical path across successful source saves. A rename uses a separate key. Reusing a path can expose an older draft, so review it before restoring.

### Local storage and limits

Tauri’s app-local data directory contains a separate `.checkpoints-v1` folder. It cannot overlap the selected workspace or contain the active document. The filename is the lowercase SHA-256 digest of the UTF-8 path plus `.json`. The record stores its hashed filename, generation, timestamp and **plaintext draft**. No source path is added to metadata. Paths or sensitive information typed into the draft remain in its text. Clearing replaces the record without secure erasure. There is no automatic pruning or aggregate storage cap.

The store rejects redirected directories, linked files and malformed records. The encoded record bound is 12 MiB plus 512 bytes for worst-case JSON escaping and metadata. Unix creates the checkpoint directory with mode `0700` and files with `0600` subject to umask. Ownership and group/other permissions are checked. Windows relies on inherited app-data permissions. A separate advisory lock coordinates checkpoint writers across instances. A same-directory temporary file is synced and atomically published after checking the active identity and prior revision. Outside programs ignoring locks can race the final checks.

Run `cargo test --locked --offline checkpoint` with cached dependencies. Tests use temporary source and data directories. Storage shares the notes helpers below and uses existing [rustix](https://github.com/bytecodealliance/rustix) with its Unix `process` feature for the effective user ID. No new Tauri capabilities are required.

## Anchored notes

`invoke("load_notes", { path })` and `invoke("save_notes", { path, revision, notes })` both resolve to `{ revision: string, notes: Note[] }`. Use the active document’s exact absolute `path`. Rust checks the session and the file’s current identity. A first load returns an empty list without creating files. A save replaces the whole list. Pass the last returned opaque revision and keep the new revision after every save, including a save of `[]` to clear notes. On conflict, keep the draft and reload before reconciling changes.

```ts
type Note = {
  id: string
  kind: "note" | "question" | "bookmark"
  body: string
  anchor: { line: number, excerpt: string, symbol: string, fingerprint: string }
}
```

Each file accepts up to 200 unique lowercase UUIDv4 IDs from `crypto.randomUUID()`. Bodies hold up to 4,000 Unicode code points. A line is a positive 32-bit integer. Excerpts hold one line of up to 240 code points. Symbols may be empty and hold up to 128 code points. Fingerprints contain 8–64 lowercase hexadecimal digits. All fields are required. Extra fields and duplicate IDs reject the entire update.

Python F9 notes can mix legacy line anchors (`10` followed by 32 lowercase hex digits) and symbol anchors (`15` followed by 32 lowercase hex digits) in one collection. Rust treats fingerprints as opaque values within the 8–64 digit limit. It does not validate their checksums, parse Python or migrate older anchors. A qualified name such as `Café.計算` uses the same 128-code-point symbol limit, including dots. The editor resolves jumps against current text. A source save can move a jump target without changing the saved line number, notes revision or anchor.

Rust uses Tauri’s local app data directory and refuses overlap between its hidden `.notes-v1` directory and a selected workspace. Each filename is the SHA-256 digest of the canonical UTF-8 document path in lowercase hex plus `.json`. Notes follow the path across saves and restarts. A rename starts a separate collection. Reopening a different file at a previously used path can show that path’s notes.

Each local UTF-8 JSON record contains `{ file, generation, notes }`. `file` is the hashed filename. The store writes no source path, full document or history. User notes and anchor fields are plaintext. New directories and records are private to the user on Unix. The 6 MiB record limit accommodates fully escaped text at the stated limits. Malformed, oversized, mismatched or linked records fail closed.

Revisions depend on both the file key and the stored bytes. A generation advances even when content repeats. An advisory `.lock` serializes saves across instances. Rust stages and syncs a temporary file alongside the record, rechecks the active document and revision, then atomically replaces the record. External programs ignoring the lock can race the final check. Neither command accepts a storage location or adds filesystem permissions.

Run `cargo test --locked --offline notes` for disposable fixtures. The store uses [RustCrypto sha2](https://github.com/RustCrypto/hashes) 0.11.3 and [hex](https://github.com/KokaKiwi/rust-hex) 0.4.3, both available under MIT or Apache-2.0. Both were already in the dependency lockfile.

### Export saved notes as Markdown

Call `invoke("export_notes", { path, revision })` with the active document’s exact path and the revision returned by `load_notes` or `save_notes`. It resolves to `true` after creating the export or `false` when the native Save dialog is canceled. Other failures reject the call. An empty collection, invalid record, stale revision or inactive file fails before the dialog opens.

Choose a new `.md` file in an existing folder. The suggested filename is `notes.md`. The command accepts neither a destination nor note content from the frontend. No session, workspace or notes lock is held during the dialog. Rust checks the active file identity and persisted revision again after selection and before publishing the staged file. A destination that already exists, even one created during export, is never replaced. Linked destinations and redirected parent directories are refused.

The UTF-8 document lists saved notes in order with kind and original line number. Symbol, excerpt and body are literal Markdown code blocks with fences longer than any backtick run in the field. The export adds no source path, ID, fingerprint, revision, draft or document text. Text explicitly present in saved fields is preserved, including any paths a user wrote there. Glimpse performs no upload. The chosen folder may have its own sync policy.

Source read-only mode permits export. If a source save replaces the active file while the dialog is open, that export fails even when the notes revision is unchanged. Start a new export after the save. Run `cargo test --locked --offline notes::tests::python` for mixed anchors, source replacement, a fresh session and read-only Markdown export.

Run `cargo test --locked --offline export` for temporary-file tests with an injected dialog selection. The implementation reuses [rfd](https://github.com/PolyMeilex/rfd) for the native Save dialog and [tempfile](https://github.com/Stebalien/tempfile) for same-directory staging and no-overwrite publication.

## Reader preferences

`invoke("load_reader_settings")` returns `{ defaultLevel: 3, fontSize: 14 }` when no preferences exist. Loading defaults creates no files. To save, use `invoke("save_reader_settings", { settings: { defaultLevel: 2, fontSize: 16 } })`. A successful save resolves with no value.

Both `defaultLevel` and `fontSize` are required integers. Reading levels run from 1 through 4 and font sizes from 12 through 24, inclusive. The optional `display` object controls how the editor shows source. The separate top-level `blockSummaries` flag controls whether to show a short summary of the current block while reading.

The optional top-level `readingKeys` object assigns shortcuts only in F6 reading mode. The default layout is shown below.

```json
{
  "readingKeys": {
    "outline": "1",
    "summary": "2",
    "preview": "3",
    "source": "4",
    "nextBlock": "j",
    "previousBlock": "k",
    "browseBlocks": "b"
  }
}
```

A custom layout must supply all seven keys exactly once with distinct single-character strings from `a`–`z` or `0`–`9`. Extra keys, nulls, duplicate assignments and numeric values are invalid. Missing layouts in older settings and profiles use the defaults. Settings responses, saved settings, named profiles and version 1 portable profiles omit the default layout. F6, Escape, arrows and Space remain fixed. The frontend handles these shortcuts in reading mode and leaves ordinary typing alone.

The optional top-level `evidenceRows` preference controls how many evidence rows are initially shown. Set `evidenceRows` to 0 to show source evidence only on demand. The only accepted JSON integers are 0, 3, 5 and 10, independently of `previewLines`. Older settings and profiles without this field use 5. Settings responses, saved settings, named profiles and version 1 portable profiles preserve 0, 3 and 10. Saving 5 restores the default and omits the field.

The optional top-level `previewLines` preference accepts only JSON integers from 1 through 5. It controls how many representative body lines the editor shows at level 3 (Preview). The signature and closing boundary are separate from this count. Other reading levels are unaffected. Missing values in older settings and profiles default to 3. Saving 3 or omitting the key restores that default. Settings, load responses, named profiles and version 1 portable profiles omit the default and preserve other valid counts.

The optional top-level `smartPairs` setting enables automatic bracket and quote pairing in the primary editor only. It accepts JSON booleans. Older settings and profiles default to `false`. A full save with `false` or without the key turns pairing off. Settings, named profiles and version 1 portable profiles preserve `true` and omit `false` when serialized. Native code only stores the preference. It provides no suggestions, code execution or completion service.

Set the optional top-level `localCompletions` field to JSON `true` to enable **Show file completions** (Ctrl+Space) in the editable primary editor. Omit it to turn completions off. Older settings and profiles default to off. Reader settings, named profiles and version 1 portable profiles reject explicit `false`, `null`, strings and numbers. This flag is independent of `smartPairs`.

The editor offers file symbols on explicit request from the current live buffer. These suggestions make no scope or type guarantees. Native code stores only the opt-in flag and adds no completion commands, source reads or network requests.

Typography preferences are optional top-level fields in `reader-settings.json`. Older files use the defaults below. The saved JSON and load response omit each default independently. Saving without a field resets that preference.

| Field | Accepted values | Default |
| --- | --- | --- |
| `fontFamily` | `"system"`, `"menlo"`, `"monaco"`, `"courier"` | `"system"` |
| `lineSpacing` | `"compact"`, `"standard"`, `"relaxed"` | `"standard"` |
| `ligatures` | Boolean | `false` |

Desktop maps these names to local monospace font stacks and line heights of 1.4, 1.65 and 1.9 respectively. The system stack is `ui-monospace, Menlo, monospace`. Ligature support depends on the installed font. Native settings accept no custom font paths, URLs or CSS and download no fonts.

Summaries default to enabled, including for legacy files with or without `display`. Only JSON booleans are accepted for `blockSummaries`. Saving `false` persists the flag. Saving `true` or omitting the key restores the default. Both the file and the load response omit the key when enabled. The native settings file stores no summary text, line numbers or source excerpts.

The optional top-level `summaryPlacement` accepts only the exact strings `"inline"` and `"file"`. Omit it to use the bottom reading line, including when loading older settings or profiles. Saving a full settings object without this field restores the bottom placement. Explicit `"bottom"` and `null` are invalid.

With `"summaryPlacement": "inline"`, the primary editor shows an available summary above the active declaration while Context is closed. The `blockSummaries` flag controls visibility independently of placement. Include the chosen `summaryPlacement` alongside `"blockSummaries": false` to keep either override while summaries are hidden. Settings, named profiles and version 1 portable profiles preserve the selected placement. Placement leaves source text and the reference pane unchanged.

The optional top-level `tradeoffHints` preference defaults on, including in older settings and profiles. Set `"tradeoffHints": false` to hide the outlined triangle on an active summary with verified trade-off evidence. Omit the key to restore hints. Reader settings, named profiles and version 1 portable profiles accept only literal JSON `false` when present. This choice persists independently of `blockSummaries` and `peekInsights`. Native storage records no evidence text or line numbers.

Set the optional top-level `symbolBreadcrumbs` field to JSON `true` to enable the primary editor’s symbol trail. Omit it to disable the trail. Older settings and profiles default to off. Explicit `false`, `null`, strings and numbers are invalid. Reader settings, named profiles and version 1 portable profiles preserve only the opt-in flag. Symbol names, caret positions and source text stay out of the preference.

Omit the top-level `peekInsights` field to enable local explanations of imported functions in F8 Peek under Evidence and Dependencies. This is the default for older settings and profiles. Set `"peekInsights": false` to disable them independently of `blockSummaries`. Reader settings, named profiles and version 1 portable profiles accept only literal JSON `false` when the key is present. Explicit `true`, `null`, strings and numbers are invalid. Explanations describe the imported function using the verified text already in Peek. The preference adds no file reads or network requests and stores no source or findings.

The optional top-level `blockTreatment` preference selects how the primary and reference editors display code blocks. It accepts four exact, case-sensitive JSON strings.

| Value | Treatment |
| --- | --- |
| `"minimal"` | Minimal separators (default) |
| `"document"` | Plain, unadorned code |
| `"bordered"` | Function outlines |
| `"guides"` | Indentation guides |

Older settings and profiles use `"minimal"`. Saving `"minimal"` or omitting the field resets the preference. Settings files, load responses, named profiles and version 1 portable profiles omit the default and preserve the other three values. This visual preference leaves source and indentation unchanged.

The optional top-level `focusDimming` preference controls dimming outside the active function or method. It accepts only the exact strings `"off"`, `"subtle"` and `"medium"`. Older files default to `"off"`. Saving `"off"` or omitting the key disables dimming. Both the saved JSON and the load response omit the key when off. This preference is independent of `display` and `blockSummaries` and never changes source.

The optional top-level `contextLimitKiB` sets a local size limit for F8 Preview context. It accepts only the integers `0`, `8`, `32` and `128`. Missing or zero means unlimited, including for older files. Saving zero or omitting the field clears a previous limit. Both the saved JSON and the load response omit the field when unlimited.

The editor counts the exact UTF-8 bytes of the assembled preview, including separators. One KiB is 1,024 bytes. A preview exactly at the limit fits. Native settings store only the chosen number. This preference leaves the separate workspace attachment and reference read limits unchanged.

Send the full settings object on each save, including any overrides to keep. This example sets level 3 to show two body lines, selects three evidence rows, limits F8 context to 32 KiB, enables subtle dimming, disables summaries, enables smart pairs, wraps lines and shows trailing whitespace.

```ts
await invoke("save_reader_settings", {
  settings: {
    defaultLevel: 2,
    fontSize: 16,
    blockSummaries: false,
    smartPairs: true,
    previewLines: 2,
    evidenceRows: 3,
    focusDimming: "subtle",
    contextLimitKiB: 32,
    display: {
      wrap: true, lineNumbers: "absolute", activeLine: true, whitespace: "trailing",
      cursorStyle: "wide",
      readingWidth: 100,
      tabWidths: { default: 2, python: 4, rust: 4 }
    }
  }
})
```

| Display field | Accepted values | Default |
| --- | --- | --- |
| `wrap` | Boolean | `false` |
| `lineNumbers` | `"absolute"`, `"relative"`, `"off"` | `"absolute"` |
| `activeLine` | Boolean | `true` |
| `whitespace` | `"off"`, `"trailing"`, `"all"` | `"off"` |
| `cursorStyle` (optional) | Exact string `"wide"` or `"underline"` | Standard caret (omitted) |
| `readingWidth` (optional) | Integer `80`, `100` or `120` | Full width (omitted) |
| `tabWidths` (optional) | Object with any subset of `default`, `javascript`, `typescript`, `python`, `rust`. Each value must be the integer `2`, `4` or `8` | `{}` |

Omit `display.cursorStyle` to restore the standard caret. Older settings and profiles use this default. Reader settings, named profiles and version 1 portable profiles preserve either custom style. Explicit `"standard"`, `null`, unknown values and duplicate keys in stored or imported JSON are invalid. Cursor appearance affects only the visual caret and leaves source text unchanged.

Set `display.readingWidth` to center the code viewport in each primary and reference pane at approximately that many monospace columns plus gutters, within the available space. Omit it for full width. Wrapping remains independent. Long lines scroll horizontally with Wrap off and soft-wrap with Wrap on. Reader settings, named profiles and version 1 portable profiles preserve the width without changing source text.

Tab widths affect visual tab stops only. They never change source text or indentation. An absent `default` means four columns. Each missing language inherits the default. The example uses two columns except for Python and Rust, which use four. Explicit overrides survive reader settings, named profiles and version 1 portable profile round trips, even when equal to the inherited width. Empty maps are omitted.

Legacy two-key files and existing four-field displays remain valid. Saving replaces the full settings object, so omitting `display` resets it to defaults. A supplied `display` still requires `wrap`, `lineNumbers`, `activeLine` and `whitespace`. The saved JSON and load response omit `display` when these four fields have their defaults, the caret is standard, reading width is full and there are no tab overrides. Nulls, arrays, unknown fields, numeric strings and duplicate keys in stored or imported JSON are rejected.

The native app stores these preferences in `reader-settings.json` under Tauri’s app config directory. Neither command accepts a destination path or grants filesystem access. Document contents, file paths, session history and personal details stay out of the file.

A save validates the input, writes and syncs a temporary file in the same directory, then atomically replaces the settings file. Invalid input leaves the previous settings intact. Loading rejects malformed files, files over 4 KiB and storage errors without rewriting the file. Both commands refuse symlinks at the app directory or settings file. An explicit valid save can replace malformed JSON.

Run `cargo test --locked settings` for isolated temporary-directory and input validation tests. They never use the installed app’s configuration.

## Named reading profiles

`invoke("load_reader_profiles")` returns `{ revision: string, profiles: Array<{ name: string, settings: ReaderSettings }> }`. A missing store yields an empty list and a usable revision without creating a directory, file or lock.

`invoke("save_reader_profiles", { revision, profiles })` replaces the entire ordered list and returns the same shape with a new opaque revision. Pass the last returned revision and use an empty array to clear the list. Reload and review before retrying a stale or busy write. Neither command changes active preferences. Apply a chosen profile separately through `save_reader_settings`.

Up to 12 profiles are allowed. Saves reject control characters, trim surrounding Unicode whitespace and require 1–40 Unicode scalar values per resulting name. Names must be unique after trimming. Comparison is exact and case-sensitive. Each settings object follows the reader preferences schema above, including legacy two-key settings and default omission. Unknown fields are rejected. Only use descriptive names, since names are stored in plaintext. Profiles have no source, path, theme or credential fields.

The app config directory holds `reader-profiles.json` with an internal generation and the profiles array. The 11 KiB cap accommodates twelve fully populated profiles including custom reading shortcuts. Explicit saves use a separate `reader-profiles.json.lock`, compare the current revision under the lock and check again before atomic replacement of the synced temporary file. Linked, malformed and oversized records are rejected without rewriting them. The lock coordinates cooperating writers. External tools can bypass it. Run `cargo test --locked --offline settings::profiles` for isolated tests.

### Portable reading profile

| Tauri call | Result |
| --- | --- |
| `invoke("import_reader_profile")` | Opens a native file picker. Returns one validated `{ name: string, settings: ReaderSettings }` or `null` on cancel. |
| `invoke("export_reader_profile", { profile })` | Validates one profile before opening the native Save dialog. Returns `true` after creating a new file or `false` on cancel. |

Neither command accepts a filesystem path. Invalid input and file errors reject the call. Import only returns a preview. Saving a profile, handling duplicate names and applying settings require separate actions. Export uses the supplied profile and never reads the active document, saved list or other preferences.

The exchange file is UTF-8 JSON with a case-insensitive `.json` extension and a maximum of 4,096 bytes including whitespace. Version 1 has exactly two top-level fields. For example,

```json
{
  "version": 1,
  "profile": {
    "name": "Review",
    "settings": { "defaultLevel": 2, "fontSize": 16 }
  }
}
```

The version must be the integer `1`. The profile requires exactly `name` and `settings`. Names must already be trimmed, contain 1–40 Unicode scalar values and have no control characters. Settings use the reader preferences schema above, including the legacy two-key form. Default overrides are omitted on export. Unsupported versions, duplicate JSON keys, unknown fields at any level and invalid nested values are rejected.

The picker suggests `reading-profile.json` for export. Import checks for a regular, singly linked file and rechecks its identity after reading. Both operations reject redirected directories and symbolic links in the returned path under the existing storage rules. Export syncs a temporary file in the destination directory and publishes it only if the destination is still unused. It never replaces an existing file.

The file is plaintext. Review the name before sharing it. No profile-list revision, source, paths, appearance, history, notes or credentials are added. Glimpse performs no upload. The chosen folder may have its own sync policy.

Run `cargo test --locked --offline settings::profiles::portable` for isolated tests with injected dialog results.

## Appearance

`invoke("load_appearance")` reads `appearance.json` in Tauri’s app config directory. If absent, it returns `{ mode: "dark", dark: {}, light: {} }` without creating anything. Appearance is independent of `reader-settings.json`.

`invoke("save_appearance", { settings: { mode: "system", dark: { accent: "#A1B2C3" }, light: {} } })` replaces the whole appearance and resolves with no value. All three fields are required. Use `"dark"`, `"light"` or `"system"` for `mode`. Each palette is an object containing only overrides. Omit a key to use its built-in color. Each value must be a string containing `#` followed by exactly six ASCII hex digits, in either case.

| Palette group | Optional keys |
| --- | --- |
| Surface | `bg`, `panel`, `ink`, `dim`, `line`, `accent`, `selection` |
| Code | `keyword`, `function`, `variable`, `property`, `type`, `string`, `number`, `comment`, `operator`, `constant`, `class`, `parameter`, `punctuation` |
| Diagram | `diagramBg`, `nodeBg`, `nodeLabel`, `connector`, `activePath` |
| Explanation and insights | `explanation`, `strength`, `tradeoff` |

The three explanation and insight keys are optional colors in either palette. Native settings and version 1 portable themes preserve their absence in older files and reject them in both style maps.

Optional top-level `darkStyles` and `lightStyles` objects store independent overrides for the Code keys above. Each entry requires exactly two booleans, `bold` and `italic`. For example, `"darkStyles": {"comment": {"bold": true, "italic": false}}` changes dark comments only. Empty maps are valid. Older files remain valid and absent style fields stay omitted on save. To remove an override, omit it from the replacement settings.

Colors and styles are independent. Native settings and version 1 portable themes leave absent overrides absent, including when an older theme customizes the parent tokens. The frontend resolves these defaults separately for each palette.

| Label | Key | Inherited color | Inherited style |
| --- | --- | --- | --- |
| Classes | `class` | `type` | `type` |
| Parameters | `parameter` | `variable` | `variable` |
| Punctuation | `punctuation` | `ink` | Normal weight and upright text |

The frontend uses `--class`, `--parameter` and `--punctuation` with corresponding `-style` and `-weight` variables. An explicit style with both flags set to `false` overrides inherited bold or italic formatting.

Unknown keys, nulls, invalid styles and invalid colors are rejected. Loading rejects duplicate JSON keys, malformed data and files over 4 KiB without rewriting them. A valid save can replace malformed data. Invalid saves leave the previous file intact.

The appearance and active reader settings files use the same 4 KiB storage limit and atomic replacement procedure. The store rejects redirected config directories, linked files and nonregular files. Neither appearance command accepts a path or requires a filesystem permission. Run `cargo test --locked --offline settings` for both sets of isolated tests.

### Portable Glimpse themes

`invoke("import_appearance")` opens a native file picker and returns a validated `Appearance` draft or `null` on cancellation. It never applies or saves the draft. After review, use the separate `save_appearance` command to persist it.

`invoke("export_appearance", { appearance })` validates the supplied appearance before showing a native Save dialog suggesting `glimpse-theme.json`. It creates a new file and returns `true`, or returns `false` on cancellation. Neither command accepts a path from the frontend. Invalid data, unsafe paths, existing destinations and I/O failures reject the call.

The portable file is plaintext UTF-8 JSON with a case-insensitive `.json` extension. The 16 KiB limit includes all whitespace. The only top-level fields are integer `version` equal to `1` and `appearance` matching the schema above. Both style maps are optional. Unknown or duplicate fields are rejected throughout the file.

```json
{
  "version": 1,
  "appearance": {
    "mode": "system",
    "dark": { "accent": "#A1B2C3" },
    "light": {},
    "darkStyles": { "keyword": { "bold": true, "italic": false } }
  }
}
```

The same path checks as portable reading profiles apply. Import requires a regular singly linked file and checks its identity again after reading. Export syncs a staged file in the selected directory and publishes it without overwriting. The theme contains only appearance settings. No source, profile, local path or account data is added and Glimpse performs no upload. Run `cargo test --locked --offline portable` for isolated tests with injected picker results.

### VS Code theme subset

`invoke("import_vscode_theme")` takes no arguments. A native picker selects one local file. Cancel resolves to `null`. Success returns exactly `{ colors: Partial<Colors>, styles: Styles, skipped: number }`. The two sparse maps contain only surface and code colors and code styles respectively. No mode, diagram fields or file metadata are returned. The caller chooses which draft to update. Import never applies settings, writes files, executes code or follows includes, schema links or external token files.

The portable reader requires a regular, singly linked UTF-8 file with a case-insensitive `.json` extension and rechecks its identity after reading. The 256 KiB limit includes whitespace. The root must be a strict JSON object. Comments, trailing commas, duplicate keys at any depth and files without any usable color or style reject the import. Colors must be exactly `#RRGGBB` with ASCII hex digits in either case. Short forms and alpha channels are unsupported.

For each surface the first valid workbench entry in the listed order wins, independent of JSON object order.

| Glimpse key | VS Code `colors` keys in priority order |
| --- | --- |
| `bg` | `editor.background` |
| `panel` | `sideBar.background`, `panel.background` |
| `ink` | `editor.foreground`, `foreground` |
| `dim` | `descriptionForeground`, `editorLineNumber.foreground` |
| `line` | `panel.border`, `sideBar.border`, `editorGroup.border` |
| `accent` | `focusBorder`, `textLink.foreground`, `button.background`, `editorCursor.foreground` |
| `selection` | `editor.selectionBackground`, `selection.background` |

A `tokenColors` rule takes a `scope` string or an array of strings. Each may list comma-separated scopes. Surrounding whitespace is trimmed. Matching is case-sensitive and accepts the scope itself or a dotted descendant, with the most specific mapping taking priority. Each segment may contain ASCII letters, digits, hyphens and underscores. Wildcards, parent selectors and exclusions are unsupported.

| Glimpse key | TextMate scopes |
| --- | --- |
| `keyword` | `keyword`, `storage.modifier` |
| `function` | `entity.name.function`, `entity.name.method`, `support.function`, `variable.function` |
| `variable` | `variable` |
| `parameter` | `variable.parameter` |
| `punctuation` | `punctuation` |
| `property` | `variable.other.property`, `variable.other.object-property`, `support.type.property-name`, `support.variable.property`, `meta.object-literal.key`, `entity.other.attribute-name`, `entity.name.property` |
| `type` | `entity.name.type`, `entity.name.struct`, `entity.name.enum`, `entity.name.interface`, `support.type`, `storage.type` |
| `class` | `entity.name.class`, `entity.name.type.class`, `entity.other.inherited-class`, `support.class`, `support.type.class` |
| `string` | `string` |
| `number` | `constant.numeric` |
| `comment` | `comment` |
| `operator` | `keyword.operator` |
| `constant` | `constant`, `support.constant`, `variable.other.constant`, `entity.name.constant` |

Rules apply in array order. The last usable `settings.foreground` and `settings.fontStyle` win independently for each mapped key. The style is always `{ bold: boolean, italic: boolean }`. Styles accept whitespace-separated `bold` and `italic`. An empty or whitespace-only string clears both flags. Mixed styles keep recognized words. Unsupported words alone leave the previous style intact.

`skipped` counts the following entries.

- Each unknown or invalid workbench color counts once. Valid lower-priority alternatives do not count.
- Each malformed, unsupported or partially supported TextMate rule counts once, regardless of how many scopes, settings or style words were dropped. Usable parts still apply. Missing or empty scopes or settings count as an unsupported rule.
- Each `semanticTokenColors` entry counts once. A present `include` counts once. A wrong container type for `colors`, `tokenColors` or `semanticTokenColors` counts once per section, including a string reference to a token file.
- Other top-level fields and rule metadata outside `scope` and `settings` are ignored without counting, including names, `type`, `$schema` and `semanticHighlighting`.

Run `cargo test --locked --offline settings::appearance::vscode` for disposable picker and mapping tests.

## On-demand workspace navigation

These native commands are independent of the single-file picker. The frontend must handle unsaved edits before opening another document.

| Tauri call | Result |
| --- | --- |
| `invoke("open_workspace")` | Opens the native directory picker. Returns `{ name: string, id: string }` or `null` on cancel. Selection does not enumerate the tree. |
| `invoke("list_workspace", { id, relativePath: "" })` | Lists the selected root. Pass a returned directory’s `relativePath` to list just that directory. Returns `{ entries: Array<{ name: string, relativePath: string, directory: boolean }>, truncated: boolean }`. |
| `invoke("workspace_overview", { id })` | Returns `{ paths: string[], readme: { relativePath: string, text: string } \| null, packageMain?: string, truncated: boolean, skipped: number }` for the current folder guide. |
| `invoke("load_workspace_level", { id })` | Returns `{ revision: string, level: 1 \| 2 \| 3 \| 4 \| null }` for the current workspace. A missing record returns `level: null` without writing. |
| `invoke("save_workspace_level", { id, revision, level })` | Saves the workspace default and returns the same shape with a new revision. Pass an explicit `null` to inherit the global reading level. |
| `invoke("load_workspace_pins", { id })` | Returns the saved pin list and opaque revision for the currently granted workspace. A missing record returns an empty list without creating anything. |
| `invoke("save_workspace_pins", { id, revision, pins })` | Replaces the ordered list and returns the new revision and eligible pins. Pass `pins: []` to clear saved paths and positions. |
| `invoke("workspace_files", { id })` | Explicitly enumerates eligible files below the current root. Returns `{ files: string[], truncated: boolean }` with sorted, slash-separated relative paths. |
| `invoke("search_workspace", { id, query, ignoreCase?, wholeWord?, pathContains?, callerFor? })` | Searches eligible disk text and returns `{ matches: Array<{ relativePath: string, line: number, column: number, preview: string, matched?: string }>, truncated: boolean, skipped: number }`. |
| `invoke("workspace_symbol_candidates", { id, query, pathContains?, ignoreCase? })` | Returns eligible disk snapshots containing the literal query as `{ files: Array<{ relativePath: string, text: string }>, truncated: boolean, skipped: number }`. |
| `invoke("open_workspace_file", { id, relativePath })` | Returns the same `{ path: string, text: string }` as `open_file`, with the same UTF-8, size, save and session history rules. Use the returned document path for save and history. |
| `invoke("open_workspace_caller", { id, path, relativePath, specifier, reviewed })` | Opens a reviewed workspace caller as the primary document and returns `{ path: string, text: string }`. |
| `invoke("peek_workspace_file", { id, relativePath })` | Returns `{ relativePath: string, text: string }` for an eligible workspace file up to 512 KiB (524,288 bytes). The response contains only the requested relative path and the full disk text. |
| `invoke("read_workspace_reference", { id, path, relativePath })` | Returns `{ relativePath: string, text: string }` for a different eligible workspace file up to 512 KiB (524,288 bytes). |
| `invoke("read_context_attachment", { id, path, relativePath })` | Returns `{ relativePath: string, text: string }` for another eligible workspace file up to 128 KiB (131,072 bytes). |
| `invoke("read_import_attachment", { id, path, specifier })` | Returns `{ relativePath: string, text: string }` for a different eligible imported module up to 128 KiB (131,072 bytes). |
| `invoke("peek_workspace_import", { id, fromPath, specifier, reexport? })` | Looks up a relative JS/TS import or a Python or Rust sibling module from the active document. Returns `{ relativePath: string, text: string }` with the matched workspace-relative path and complete disk text (512 KiB maximum). Only a two-hop named re-export also returns `via: { relativePath: string, text: string }`. |
| `invoke("resolve_workspace_imports", { id, fromPath, specifiers })` | Returns an array of strings or `null` values in input order. Each entry is a verified workspace-relative module path or `null`. |
| `invoke("verify_workspace_import", { id, path, relativePath, specifier })` | Returns a boolean indicating whether the candidate importer’s relative specifier uniquely resolves to the active document in this workspace. |

Only the latest successful selection grants workspace access. Treat its ID as an opaque session value. A canceled or failed selection preserves the previous grant. A replaced root requires reselection. Selecting a directory, listing it or failing to open a document leaves the active file and its history alone. Selecting a workspace does not persist the grant or create saved pins.

A listing returns up to 200 visible children, with directories first and names sorted within each group. It stops at an extra visible child or after examining 4,096 names if more remain. In either case `truncated` is true. The subset depends on filesystem order. This single-directory listing never recurses or builds an index. An eligible direct request can still open a file beyond the returned subset.

A peek uses the same root identity, path, ignore, name and link checks as a workspace open. Only UTF-8 text without NUL bytes is accepted. Oversized files reject the request without returning partial text. The ordinary editor limit remains 16 MiB. A peek reads from disk even for the active file. It leaves unsaved edits, the save grant, the last confirmed disk text and session history untouched. To edit a peeked file, open it explicitly.

After the single bounded read, `peek_workspace_file` checks the workspace grant, root identity, path components and current `.glimpseignore` and `.gitignore` rules again. The path must still identify the file held open during the read. A replacement, new link or new exclusion rejects the snapshot. These checks cannot detect every in-place edit or prevent changes after verification. Run `cargo test --locked --offline workspace::tests::peek` for disposable fixture checks.

Listings and direct file peeks can overlap each other and a workspace file open. Reference reads, attachment reads, import peeks and dependency lookups hold the document session to keep the active file stable. Concurrent operations that require the session can return a busy error. While the native folder picker is visible, the current workspace stays available and another folder picker cannot open. A new selection waits for ordinary workspace reads. Quick Open releases the workspace lock before traversal and rejects results if the grant changes or the root is replaced.

On macOS, a selected root under `/tmp`, `/var` or `/etc` may resolve to the corresponding `/private` directory only when the remaining path is identical. This exception applies only to the system prefix at selection. Links within a workspace remain excluded.

### Read-only reference split

Pass the current workspace ID, the active file’s exact absolute `path` and the other file’s slash-separated workspace-relative `relativePath`. The reference can be in another directory under the same root. References and F8 attachments share the same identity and eligibility checks on both paths, including current `.glimpseignore` and `.gitignore` rules. Stale grants, a replaced active file, same-file aliases, links, traversal and excluded paths fail. Reference reads accept complete UTF-8 text without NUL bytes up to 512 KiB. The F8 attachment limit remains 128 KiB. Neither command truncates text.

Both commands keep the original file handles open through a single bounded read. Before returning text, they recheck the active and target paths against the selected root and current ignore rules. Replacing either file, even with identical bytes, introducing a link or excluding either path during the read invalidates the result. These checks cannot detect every in-place edit or prevent later changes.

Each request returns an independent disk snapshot with original line endings. Request it again to refresh. Native code does not watch or persist the reference, grant permission to save it, or change the active document, history or save baseline. Both commands work during read-only exploration. In-place edits to the active file keep its identity and remain subject to the normal save conflict checks.

### F8 Preview attachments

For manual excerpts, call `read_context_attachment` with the same arguments and scope as a reference read. The editor selects the requested lines locally from the full attachment text. Native code does not store attachments, copy to the clipboard or send data externally. Copying the preview remains an explicit user action.

For **Attach imported definition**, call `read_import_attachment` with the current workspace ID, exact active absolute `path` and unquoted import `specifier` on explicit selection. The direct JS/TS, Python and Rust resolution rules of `peek_workspace_import` apply without re-export traversal. The active file and its aliases are excluded. The 128 KiB limit applies to the entire module before excerpt selection. Native code checks size before reading, bounds the read, then verifies both identities, current rules and unique resolution again.

The editor selects whole lines of a unique imported declaration. Desktop manages up to four distinct workspace files across both attachment types. Each native call checks one file independently, with a 128 KiB limit per file. A successful read grants no save access and cannot substitute for checking another target or the current active document. Native code retains no selection, parses no declarations and never accesses the clipboard.

On explicit Copy, repeat each original request serially because concurrent calls can encounter a busy session. Compare each returned relative path and complete text, including line endings, with the selected snapshot. An import can resolve to a different path with identical text. Stop copying on any failure or mismatch. Discard pending results when the document or workspace changes. These reads do not form an atomic snapshot across files. An earlier file can change while later requests run.

Run `cargo test --locked --offline workspace::tests::attachment`, `cargo test --locked --offline workspace::tests::imports::attachment` and `cargo test --locked --offline workspace::imports::lookup` for disposable fixture checks.

### Workspace reading level

Load using the current workspace grant ID and pass the returned opaque revision on save. The required `level` value is a JSON integer from 1 through 4 or `null`. Resetting to inheritance keeps a generation marker so a stale writer cannot restore an earlier override. On conflict, reload before deciding whether to save again. A stale grant, replaced root or invalid record rejects the operation. Neither command modifies the active document, global settings, profiles or pins.

The private `.workspace-level-v1` directory under Tauri app-local data must be outside the workspace. Each JSON record is capped at 1 KiB and contains only the hashed workspace key, generation and nullable level. The key uses the canonical root path and filesystem directory identity with a separate namespace from pins. Reselecting the same root can recover its override. Moving or replacing the directory can leave an old record inaccessible.

Writes use the same advisory locking, privacy checks and synced atomic replacement as pins. Locks coordinate cooperating writers. The revision check cannot prevent an unrelated process from replacing files after verification. Unix checks ownership and private permissions. Windows relies on inherited app-data permissions.

### Optional saved workspace pins

Use the two pin commands only for explicit user actions. Both return the same shape.

```ts
type Pin = {
  path: string
  position?: { line: number, column: number, level: 1 | 2 | 3 | 4 }
}
type Snapshot = { revision: string, pins: Pin[] }
```

Use the current workspace ID and at most 12 unique slash-separated workspace-relative file paths. Omit `position` if unknown. If present, all three fields are required. Line and UTF-16 column are one-based positive JavaScript safe integers. A tab counts as one code unit. Positions are hints and can drift as a file changes. The native commands do not read source text to check coordinates. Invalid shapes, extra fields, duplicate paths, absolute paths, traversal, control characters and names blocked by the workspace policy reject the request.

Both commands recheck the root and each path against the current workspace rules. Missing, inaccessible, linked, excluded, nonregular and over-16-MiB files are omitted. A load never rewrites the saved list. A save persists only the returned subset, which can be empty. A stale ID or replaced workspace root rejects the request. Pins follow relative names across ordinary file replacements. No pin grants access, opens a document, changes session history or triggers a background save. Use the normal guarded workspace open to select a file and check its text eligibility.

Load before saving and pass the last returned revision. Clearing keeps a generation marker to reject stale writes. A per-workspace advisory lock coordinates writers. The app syncs a staged file and checks the root, retained paths and previous revision before atomic replacement. On a conflict, keep session pins and reload for review. A change in file eligibility alone can change the returned subset without changing the stored revision.

Tauri’s app-local data directory contains a private `.workspace-pins-v1` directory outside the workspace. Its 128 KiB JSON records are keyed by a SHA-256 digest of the canonical root path and filesystem directory identity. Moving the workspace or changing its filesystem identity can leave an earlier record inaccessible. Each record contains a hashed key, generation, plaintext relative filenames and optional positions. Filenames can be sensitive. No source, absolute path, workspace grant or credential field is saved. Clearing does not securely erase earlier bytes. Unix checks owner and group/other permissions. Windows uses inherited app-data permissions.

Run `cargo test --locked --offline workspace::pins` for disposable fixture checks.

### Folder overview

Request `workspace_overview` for the folder browser root only. Direct file opens bypass it. The command shares the Quick Open scan slot, traversal limits and exclusions, including both ignore files, with a smaller cap of 1,024 sorted workspace-relative file paths. A stale grant or replaced root rejects the request. The scan leaves the active document and history untouched and builds no persistent index.

Only the first eligible root name in the returned paths is considered, in order of preference `README.md`, `README.txt`, then `README` (exact spelling). The command verifies the file before and after reading. Treat the returned UTF-8 text as untrusted plain text. A missing README yields `null`. An unreadable, replaced, oversized (over 64 KiB), invalid UTF-8 or NUL-containing README yields `null` and adds one to `skipped`. No partial text is returned.

If the scan includes the exact root `package.json`, the guide also reads up to 64 KiB of verified UTF-8 manifest text, checking identity and exclusions before and after reading. An unreadable, replaced, oversized, invalid UTF-8 or NUL-containing manifest adds one to `skipped`. The optional `packageMain` hint requires a JSON object with a single top-level string `main`. After removing at most one leading `./`, the value must exactly match a scanned path that still passes workspace file checks. Absolute paths, traversal, backslashes, links and excluded files are ineligible. Missing, malformed or unusable hints leave the field absent and filename suggestions available.

No manifest text or other manifest fields are returned. The guide never resolves modules, guesses extensions, executes scripts or reads a destination’s contents to verify the hint. Apart from the root README, root manifest and ignore rules, no file contents are read.

`truncated` means a traversal limit stopped the scan, so even a root README can be absent from the snapshot. `skipped` also counts directory iteration errors and unreadable subtrees. Policy exclusions do not add to this count. Open suggested paths through the usual workspace checks.

### Quick Open

Call `workspace_files` once when opening the file picker. Filter the returned paths locally. Choosing a result uses the existing unsaved-document and note checks, followed by `open_workspace_file` with the same ID and relative path. Opening rechecks access and text eligibility. A binary or oversized file can appear in search because enumeration never reads document contents. Only directory metadata and scoped `.gitignore` and `.glimpseignore` rules are needed.

The native command walks depth-first on a blocking worker. It permits one explicit scan at a time, with no background index, cache or watcher. The limits are 512 directories including the root, 32,768 inspected names including exclusions, 4,096 files and 512 KiB of combined UTF-8 path bytes. A cooperative 750 ms deadline bounds traversal between operations. Individual filesystem calls and rule compilation can take longer. When a limit cuts the walk short, `truncated` is true. Filesystem order determines the subset before sorting.

Run `cargo test --locked --offline workspace::scan` and `cargo test --locked --offline workspace_files` for traversal, limits and grant changes.

### Find in Files

Call `search_workspace` explicitly with the current workspace ID and a literal query of 1–128 UTF-8 bytes. By default matching is case-sensitive and allows substrings, including for workspace caller searches. Whitespace is significant. CR, LF and NUL are rejected. Search returns only the first qualifying occurrence on each matching line, sorted by relative path and then line. CRLF, CR and LF each count as one line break. Lines and columns start at 1. Columns count UTF-16 code units from the original line start, so a tab counts as one and an emoji such as 🦀 counts as two. The preview is a plain substring up to 256 UTF-8 bytes containing the full match. Render it as text. Its start may differ from the source line start.

Use the optional top-level string `pathContains` to narrow the search by a case-sensitive literal substring of the slash-separated workspace-relative path. For example, `{ id, query: "run", pathContains: "src/", ignoreCase: true }` matches `Run` in `app/src/main.rs` and skips `app/SRC/main.rs`. The filter also accepts fragments like `.rs` anywhere in the path. It performs no globbing, regex matching, normalization or path resolution. Both text flags apply only to file contents.

Omit `pathContains` for an empty filter. Spaces are significant, including a filter of only spaces. A nonempty filter must be valid Unicode, 1–128 UTF-8 bytes, without CR, LF or NUL. Eligible paths are filtered before consuming candidate slots, collected path bytes or content budgets. Nonmatching files contribute no hits or skipped reads. Directory visits, inspected names, ignore checks, deadlines and grant checks still apply across the workspace. A traversal limit can leave results partial even when no paths match.

Pass `ignoreCase: true` or `wholeWord: true` independently or together. Omit disabled flags. Explicit `false` is rejected. Ignore case uses Unicode simple case folding on an escaped literal. There is no regex input, normalization or multi-character expansion such as `ß` to `ss`. Whole word checks the immediately adjacent code point on each side. Neither may be a Unicode letter, mark, number, connector punctuation, `$`, U+200C or U+200D. Line boundaries qualify.

With either text option enabled, each hit includes `matched`, the exact substring on disk. Use that text to recheck the editor target and check both neighbors again for whole-word hits. When both text options are omitted, even with a path filter, hits omit `matched` and the original query is the target. If the first qualifying match exceeds 128 UTF-8 bytes after case folding, search omits that line, sets `truncated` and continues with later lines. This does not increment the skipped-file count.

Search uses Quick Open’s traversal and exclusions, then rechecks access with the same protected file handles as workspace peeks. It reads disk snapshots only. It does not open a document, change history or save permissions, persist queries or results, or build an index. Recheck the hit against the editor text when navigating because the file or buffer can differ. A stale ID or replaced root rejects the request. Quick Open and Find in Files share one scan slot. Folder selection and document operations can continue during a scan.

- Up to 1,024 candidate files, 512 KiB per file and 16 MiB of candidate text per request. The Quick Open directory, inspected-name, path-byte and traversal-time limits also apply. A cooperative two-second overall deadline includes traversal. A filesystem operation or ignore-rule compilation can run past it.
- At most 200 matches. `truncated` signals omitted work or results due to a limit. A complete search with exactly 200 hits returns `false`.
- `skipped` counts failed candidate reads, oversized files, invalid UTF-8, NUL-containing content and unreadable entries or subtrees encountered during traversal. Each unavailable subtree counts once. Paths excluded by the normal workspace filters, including links, are outside the candidate set. A failure to validate the root or its ignore rules rejects the search.

Run `cargo test --locked --offline search` for disposable workspace checks. The command uses the existing workspace policy, Rust string matching, [Rust regex](https://github.com/rust-lang/regex) for optional matching and the shared Rust reader. It adds no filesystem permissions or dependencies.

### Find Workspace Symbols

Call `workspace_symbol_candidates` only for an explicit query. It uses the current workspace grant and the default case-sensitive literal query rules, traversal, exclusions, protected reads and shared scan slot of Find in Files. The command reads disk snapshots without opening files, changing the active session or writing an index. A busy scan, stale ID or replaced root rejects the request.

Source matching is case-sensitive by default. Pass top-level `ignoreCase: true` to use Unicode simple case folding or omit the flag when off. Explicit `false` is rejected. The single-line query must be 1–128 UTF-8 bytes without CR, LF or NUL. Native code escapes the literal query and compiles it once per case-insensitive scan. For example, `k` can match `K`, while `ss` does not match `ß`. Matching happens before the response file and byte caps. It leaves the original source and paths unchanged.

The optional `pathContains` uses the same case-sensitive literal substring check as Find in Files on slash-separated workspace-relative paths. For example, `{ id, query: "run", pathContains: "src/" }` includes `app/src/main.rs` and excludes `app/SRC/main.rs`. Omit an empty filter. Spaces count. A nonempty filter must be valid Unicode of 1–128 UTF-8 bytes without CR, LF or NUL. There is no globbing, regex or path resolution.

Only eligible paths matching the filter consume candidate slots, collected path bytes, content reads or response budgets. Inspected names, directory visits, traversal failures, deadlines and grant checks still apply across the workspace. Results can be partial even with no matching paths. Kind filtering happens in the editor after the bounded native scan. The IPC takes no kind argument.

Only `.js`, `.jsx`, `.ts`, `.tsx`, `.mjs`, `.cjs`, `.mts`, `.cts`, `.py`, `.pyi` and `.rs` qualify, ignoring ASCII case in the extension. Import resolution and caller verification have their own narrower path rules. Unsupported files consume no candidate slots or source byte budget. The command considers at most 1,024 eligible paths and scans up to 16 MiB, including files without hits. The 750 ms traversal and two-second overall deadlines are cooperative.

Each returned file contains a literal match under the selected case rule, possibly in a comment or reference. The editor filters declared names using that same rule and computes one-based lines and UTF-16 columns from the original source. Recheck the exact declaration spelling and location before navigating, even when Ignore case is enabled.

- Each file is limited to 250,000 UTF-8 bytes. `skipped` counts oversized, unreadable, invalid or binary candidates and traversal failures as in Find in Files.
- The response holds up to 24 complete files in relative-path order and 2 MiB of source text before JSON escaping. `truncated` signals that a traversal, time, scan or response limit prevented a complete result. No file is cut to fit. Show partial results when either flag or count indicates missing data, including incomplete editor parses.

Run `cargo test --locked --offline workspace_symbol`, `cargo test --locked --offline workspace::symbols` and `cargo test --locked --offline workspace::search` for isolated grant, filtering and limit checks.

### Read-only import lookup

Pass the current workspace ID, the exact absolute `path` returned for the active file as `fromPath`, and the unquoted string from a static import as `specifier`. For example, from `src/screens/home.tsx`, `../format` can resolve to `src/format.ts`. The editor identifies static import literals. Rust validates the path and resolves it without parsing the active buffer, executing code or reading package configuration.

Both source and target must pass the workspace checks. The source file must still have the active document’s identity. Peeking grants no save access and leaves the active buffer, conflict baseline and history untouched.

Alt+F12 uses the existing `peek_workspace_import` command for imported definitions. Each direct lookup, including each Diagram dependency, keeps both file handles open during one bounded target read (512 KiB maximum). After reading, it rechecks the importer and resolves the original specifier again under current workspace rules. Both file identities and the resolved relative path must still match. A new link, exclusion or ambiguous candidate invalidates the preview. This is a snapshot. Identity checks cannot detect every in-place edit or prevent changes after verification.

Run `cargo test --locked --offline workspace::imports::lookup` for deterministic changes during lookup using disposable files.

#### F8 Diagram dependencies

Call `invoke("resolve_workspace_imports", { id, fromPath, specifiers })` on demand with the current workspace ID, exact active absolute file path and up to 16 distinct unquoted specifier strings. Each string must be nonempty and at most 4,096 UTF-8 bytes. Duplicate strings, invalid batches, stale grants and unsupported, excluded or replaced active files reject the request. An empty array still checks the active file and returns `[]`.

The result is a `(string | null)[]` in the same order. For example, from `src/main.ts`, the input `["./helper", "some-package", "./helper.ts"]` can return `["src/helper.ts", null, "src/helper.ts"]`. Different specifiers may resolve to the same file. Missing, ambiguous, unsupported, linked, excluded, oversized or invalid text targets each produce `null` without dropping other results.

Resolution uses the single-import rules below. Native code checks each resolved file in turn as UTF-8 text without NUL bytes up to 512 KiB, discards its contents and rechecks the active file before returning. The response contains no source. Paths are a snapshot and grant no access. An explicit Peek checks the file again. The command follows no transitive imports, executes no packages and leaves the document, history and save grant unchanged.

#### Rust sibling modules

For an active file named exactly `main.rs`, `lib.rs` or `mod.rs`, use `self::helper` to look up `helper.rs` in the same directory. Import peeks, dependency lookups and imported attachments accept only `self::` followed by one simple ASCII identifier. The name must match `[A-Za-z_][A-Za-z0-9_]*` and pass workspace name checks. A lone underscore, reserved keywords, raw identifiers, nested paths, aliases, globs, file extensions and external crate paths are unsupported.

The editor checks for an unannotated top-level `mod helper;`, a direct `use self::helper::run;`, a local call to `run()` and a unique public top-level `pub fn run()` in the peeked source. Native resolution checks the path and file identity only. It does not interpret `#[path]`, expand macros, run builds or index Rust callers.

A competing `helper/mod.rs` makes the lookup ambiguous even if that file is ignored. It is never a fallback. A sibling `helper/` directory without `mod.rs` is allowed only when the directory can be checked safely. Excluded directories, links at either location, self-imports, stale grants and replaced active files fail closed. The same 512 KiB text checks apply. The returned path can be passed to `read_workspace_reference`, which independently rechecks file access. Refresh the import lookup to check module ambiguity again.

#### Python sibling modules

For an active `.py` file, pass exactly one dot followed by an ASCII identifier matching `[A-Za-z_][A-Za-z0-9_]*`. For example, `from .helpers import foo as bar` in `src/main.py` uses `specifier: ".helpers"` and can return only `src/helpers.py`. The editor identifies the import, direct use and unique definition. Native code checks the active path and reads the complete eligible sibling from disk, up to 512 KiB. The returned `relativePath` can be passed to `read_workspace_reference`, which rechecks access.

A same-name folder such as `src/helpers/` makes the lookup ambiguous, even when empty or ignored. Links, excluded files, self-imports, parent steps, dotted module chains, paths and explicit extensions are refused. There is no fallback to stubs or package initializers. This is a source lookup only. It does not run Python, inspect the Python environment or predict runtime imports.

#### JavaScript and TypeScript

A leading `./` or `../` is required. Parent steps may not cross the root, even temporarily. Links and ignored directories cannot be used as shortcuts through `..`. Bare packages, absolute paths, URL schemes, encoded paths, queries and fragments are rejected.

Explicit files use `.js`, `.jsx`, `.mjs`, `.cjs`, `.ts`, `.tsx`, `.mts` or `.cts` without extension substitution. Extensionless imports check those eight suffixes. A bare file, a link, multiple matching files or a directory alongside a matching file blocks implicit resolution. A permitted directory alone can resolve through a unique `index` candidate. A trailing slash requests only index candidates. No directory scan occurs. Only the unique target’s contents are read.

A final stem such as `./cache` can resolve to an eligible `cache.ts` when no bare `cache` entry exists. This exception covers only the generated directory names listed in `generated_directory_stem` in [the import resolver](src/workspace/imports.rs). It never permits traversal of an excluded directory, including through `..`. Each actual candidate must still satisfy workspace path, link and ignore checks.

#### Named re-exports through one or two modules

Omit `reexport` or pass `null` to read the immediate module. Pass the imported name in `invoke("peek_workspace_import", { id, fromPath, specifier, reexport: "validateSession" })` to follow one or two consecutive JS/TS forwarding modules. Each entire forwarding file must be a single statement such as `export { validateSession } from './session';`, with the same simple ASCII name, a plain quoted relative path and optional semicolon. Each path resolves relative to its own forwarding file. Aliases, wildcard exports, packages, links, exclusions, cycles, ambiguous routes and a third forward are rejected.

Direct and one-hop replies contain only `{ relativePath, text }`. With two hops those fields describe the final direct declaration candidate. The additional `via` object contains only the second forwarding file’s workspace-relative path and exact text, including whitespace and line endings. The first forwarding file and the final candidate each retain the 512 KiB limit. The second file is initially read under that limit because it could be a direct candidate. It can only be followed as a second forward if its entire text fits in 4,096 UTF-8 bytes.

After reading the final candidate, native code rechecks the active file, all route resolutions, file identities and workspace rules, and rereads each forwarding file for an exact text match. This is a snapshot. In-place edits to the direct candidate or changes after verification can still go undetected.

The candidate must begin with a matching direct function, class or variable export and have no second standalone `export` word. This conservative text filter can reject valid modules, including ones with leading comments. The editor must still verify the unique declaration with its syntax parser.

Named lookup requires the active file to have been opened under the current workspace grant. An empty or mismatched name or unsupported module rejects the request without falling back to a direct lookup. Repeat the named lookup on reference refresh and check the returned declaration path. Diagram dependencies still describe the immediate module. Caller and attachment commands are unchanged.

Run `cargo test --locked --offline --bin glimpse reexport` for isolated fixtures.

### Verify workspace callers

For caller discovery only, invoke `search_workspace` with `{ id, query: exported, callerFor: target.relativePath }`. The optional `callerFor` string is the slash-separated workspace-relative declaration file path. Omit it for ordinary Find in Files. It narrows the scan by filename before candidate, path-byte, content and hit limits. The declaration file itself is excluded. If supplied, `pathContains` also applies.

- JS/TS targets allow supported JS/TS files anywhere in the workspace except `.d.ts`, `.d.cts` and `.d.mts` declarations, ignoring ASCII extension case.
- Python targets allow only sibling `.py` files.
- Rust targets allow only sibling `main.rs`, `lib.rs` and `mod.rs` files for simple nonreserved ASCII module names up to 100 characters.

Invalid relative paths and unsupported target extensions reject the request. This filter checks path shape only. It grants no access and does not establish an import or call. Eligibility, exclusions, grant checks, traversal limits and partial reporting still apply. Reuse the verified results for list and map views.

Pass the active **target** document’s exact absolute `path`, the candidate **importer** as a workspace-relative `relativePath`, the current workspace `id` and the unquoted relative `specifier` from the importer. For example, with `src/helper.ts` active, a candidate at `ui/view.tsx` can reference it using `../src/helper`. Resolution starts in `ui` and uses the same bounded extension and index checks as import peeks.

For Python, both files must be distinct eligible `.py` siblings. With `src/helpers.py` active, a candidate `src/main.py` containing `from .helpers import foo as bar` uses `relativePath: "src/main.py"` and `specifier: ".helpers"`. The same single-dot identifier and folder ambiguity checks apply as for Python peeks. The resolved relative path and file identity must both match the active target. A same-named module elsewhere in the workspace cannot match.

For Rust, with `src/helper.rs` active, pass `relativePath: "src/main.rs"` and `specifier: "self::helper"`. Only `main.rs`, `lib.rs` and `mod.rs` in the target’s directory qualify as callers. Both files must be distinct and at most 512 KiB each. The Rust Peek resolver must find the exact active path and file identity. A competing `src/helper/mod.rs` disqualifies the match even when ignored. No directory scan or source read is added by verification.

The editor checks the saved Rust target for a unique top-level `pub fn run()` and the candidate for plain top-level `mod helper;`, `use self::helper::run;` and a direct `run()` call. Aliases, attributes, nested module resolution and dynamic dispatch are outside this subset. Native verification only establishes the module path relationship.

Only `true` verifies the path relationship. JS/TS verification still requires two distinct eligible JS/TS files. Native code checks the active document’s identity, the importer’s 512 KiB peek limit, workspace scope, links and current ignore rules. Missing or ambiguous matches, a stale workspace ID, a replaced target or an inactive path return `false`. A busy session or unavailable workspace lock can reject the invocation. Neither outcome authorizes showing a caller.

The editor identifies direct named exports and candidate calls from text. For Python it checks the saved target for a unique plain top-level function and the importer for a direct call through a single-name module-level import, optionally aliased. Native verification makes no claim about runtime binding and never executes Python.

Verification uses file metadata and scoped ignore rules without rereading source, parsing code or retaining results. It cannot detect edits made in place since the candidate was peeked. The command leaves the active document, save baseline and history unchanged. Run `cargo test --locked --offline workspace::tests::imports` to exercise both directions with temporary workspaces.

#### Open a reviewed caller in the primary editor

Use `invoke("open_workspace_caller", { id, path, relativePath, specifier, reviewed })` after handling unsaved changes. All five arguments are strings. Use the same current workspace ID, absolute active target path, relative caller path and import specifier as verification. Reread the caller with `read_workspace_reference`, check the returned path and revalidate the exact parsed call site in that text. Pass the complete returned text as `reviewed`, including any BOM and original line endings. Native code checks the module relationship. The editor checks the symbol, binding and position.

Under the document and workspace guards, native code verifies the caller and active target before and after one bounded caller read. The caller must still resolve to the active target and the caller snapshot must equal `reviewed` byte for byte. Both are limited to 512 KiB of UTF-8 text without NUL bytes. Success activates that same snapshot with normal workspace history and save rules, preserving read-only mode. Rejection leaves the current document, history and save baseline untouched. Refresh the caller results on failure. Do not fall back to an ordinary file open.

Review and activation are separate requests. An eligible replacement caller with identical text before activation can qualify. The checks cannot prevent external edits after verification. Normal save conflict checks still apply. Run `cargo test --locked --offline workspace::tests::imports::verify::activation -- --test-threads=1` for disposable caller-open checks.

### Scope and filtering

Paths are UTF-8, slash-separated, at most 4,096 bytes and 64 components. Empty paths are valid only for root listings. Absolute paths, empty components, dot traversal, backslashes, colons, links, multiply linked files and special files are refused. The native side checks the selected directory identity and resolves each component before reading. Unix lookups use directory handles and no-follow opens. Windows checks reparse points and holds directory handles during traversal.

The same name exclusions apply to direct requests and listings. They cover common dependency, VCS, cache and build directories, dot names except `.gitignore`, `.gitattributes` and `.editorconfig`, and common secret names such as environment files, credentials, tokens and private keys. See [the name policy](src/workspace/policy.rs). Exclusions are conservative and can hide ordinary source files. They cannot identify sensitive content stored under an unrelated name.

Each request checks local `.gitignore` files along its route, starting at the selected root. Later matches and deeper files take precedence. Rules support comments, anchored and directory-only patterns, escapes, wildcards, simple character classes, recursive `**` and `!` exceptions. Exceptions cannot reopen excluded parents or override the name policy. Linked, unreadable, malformed or over-budget rule files fail the request. The combined UTF-8 rule budget is 64 KiB along each root-to-directory route. Quick Open shares inherited rules across siblings.

This is a bounded Git-style matcher. It omits global excludes, Git metadata, tracked-file exceptions and advanced bracket syntax. It matches Unicode characters and conservatively treats exclusion patterns as case-insensitive on macOS and Windows. No Git process runs.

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

The native matcher above applies to listings, Quick Open, Find in Files, direct workspace opens, peeks and both sides of import checks. A folder can be selected before its rules are read. Each new lookup checks the root file. Existing result lists and active documents are not automatically refreshed or revoked. Standalone file opens are independent. For portable patterns prefer the examples above, as the terminal matcher differs on Unicode wildcards and brace syntax.

### Dependencies and checks

The picker uses [rfd](https://github.com/PolyMeilex/rfd), and [same-file](https://github.com/BurntSushi/same-file) checks file identity. The local rule translator uses [Rust regex](https://github.com/rust-lang/regex) for bounded pattern sets. [rustix](https://github.com/bytecodealliance/rustix) supplies Unix directory-relative operations. [winapi-util](https://github.com/BurntSushi/winapi-util) supplies Windows link counts. Versions are pinned in `Cargo.lock`.

Run `cargo test --locked --offline workspace` with cached dependencies. Tests use [tempfile](https://github.com/Stebalien/tempfile) fixtures and bypass the GUI.

Run `cargo test --locked --offline workspace::tests::peek` for isolated read-only access, conflict, path, link, ignore, content and byte-limit checks.

Run `cargo test --locked --offline workspace::tests::imports` for import resolution and authorization tests with disposable files.

## Local recovery drafts

Recovery keeps one optional **plaintext** draft per file, independent of the manual checkpoint, source and in-memory save history. Desktop loads it on open for review. Enable periodic recovery explicitly in History for the current open file only. Desktop owns the timer and opt-in, cancels pending work on file changes and starts each open with recovery writing disabled. There is no reader setting or native background writer.

| Command | Effect |
| --- | --- |
| `invoke("load_recovery", { path })` | Read the current recovery snapshot without creating storage. |
| `invoke("save_recovery", { path, revision, text })` | Save the complete draft if the revision still matches. |
| `invoke("clear_recovery", { path, revision })` | Remove the text and timestamp if the revision still matches. |

Each returns `{ revision: string, text: string | null, savedAt: number | null }`. Missing and cleared drafts return two null fields. An empty string is a saved draft with a Unix millisecond timestamp. Use the exact active absolute path. Missing, replaced, linked or inactive sources fail verification. A normal source save preserves the recovery record. Reopening a reused path can reveal an earlier draft.

Show an existing draft before enabling writes. Let the user compare it with the buffer using the `recovery` baseline and explicitly resolve it before replacing it. Serialize requests, keep each returned revision and ignore late results from a previous open. On conflict stop writing, keep the buffer and reload for review. Never retry a write with a newly loaded revision without review. Restoration changes the buffer only and must respect dirty and read-only guards.

Records live under `.recovery-v1` in app-local data outside the workspace. Recovery uses separate hashed path keys, revisions and per-file advisory locks. A manual checkpoint revision cannot authorize recovery writes. Clearing keeps a generation marker to reject stale writers. The checkpoint store’s 2 MiB UTF-8 limit, NUL rejection, private storage checks and synced atomic replacement apply. Metadata omits raw source paths. Draft text may contain sensitive data. Clearing does not securely erase prior bytes. There is no automatic pruning, aggregate quota or guarantee that the most recent edits reached disk before a crash.

Run `cargo test --locked --offline checkpoint` for disposable storage, writer contention, isolation, stale revisions and process restart checks covering both draft types.

## Workspace consent model

`glimpse::consent` is an offline, in-memory library. It starts denied and exposes no IPC, persistence or provider operations. The desktop preflight remains unchanged. Consent alone cannot establish account access, eligibility or billing.

A native caller must verify the active workspace and file, then supply the current workspace grant ID, provider, matching capability and trusted exact destination to `Scope::new`. The library compares opaque strings byte for byte. It cannot verify filesystem grants or approve endpoints. Call `set_scope` on each scope transition, including a fresh grant when reopening the same folder. Clear it with `None` on loss of scope. A cancelled folder picker leaves the current scope intact.

Only explicit approval should pass a pending review to `grant` with the freshly verified scope. Dismissal drops the review. Each grant creates a distinct generation. Scope changes and `revoke` invalidate pending reviews and leases, even after returning to identical settings. Cancelling one lease leaves other requests alone. Serialize scope changes with authorization checks and recheck `valid` before dispatch and before accepting a result. Cancellation cannot recall data already sent.

Run `cargo test --locked --offline --lib consent::tests` for isolated consent checks.

## Offline API budget ledger

`glimpse::budget` models API costs in integer micro-USD (1 USD = 1,000,000 micro-USD). The default ledger denies reservations. Configure one `Ledger` with fixed per-task, daily and monthly limits and an explicit Gregorian `Period`. Share clones of that ledger across all agents and use the same task ID for related work. Task totals span the task's lifetime. The caller supplies the accounting date in a consistent billing time zone and advances it monotonically. Reservations for stale or future dates fail.

Before dispatch, `reserve` requires a positive, enforceable upper bound. The caller must establish that bound independently. An estimate alone is insufficient. One lock checks all three limits against reported, estimated and reserved amounts together. A failed check reserves nothing. Pause on a limit error. A reservation confers no provider permission.

Outstanding reservations count once against each current daily and monthly cap until settlement, even across multiple rollovers. For example, with a daily limit of 80 micro-USD and a pending hold of 50 from yesterday, only 30 is available today. The task limit still applies across dates. Reported and estimated costs stay on the original reservation date. Yesterday’s settled costs count toward this month if both dates are in the same month.

`usage(task, period)` shows the task’s lifetime totals and the amounts attributed to the requested day and month. Its period totals omit holds originating in earlier periods, so subtracting them from the limits can overstate available capacity. Use `reserve` for the atomic decision. A hold left open indefinitely can block later work. A delayed provider posting may use a different billing date than the ledger’s reservation date.

Settle once against the original task, day and month. `Cost::Reported` records actual usage and releases unused capacity. Use reported zero only for confirmed zero cost. `Cost::Unknown` or dropping an unsettled reservation charges the full bound as an estimate, including cancellation with uncertain billing. Settlement is final. A report above the bound records the full amount, returns `BoundExceeded` and blocks further reservations across the ledger. Other pending work can still settle. Use `usage` to inspect the three totals separately.

This model keeps task and period totals in memory until the ledger is dropped. It cannot coordinate independent ledgers or processes, recover after restart, or enforce external prices. It has no clock, persistence, IPC, credentials, provider calls, subscription fallback or dispatch. Run `cargo test --locked --offline --lib budget::tests` for focused offline checks.

## Offline selection explanation gate

`glimpse::explanation_gate` combines consent and provider policy for one ChatGPT selection. `scope` binds a verified workspace grant ID to ChatGPT, `DirectPlanPreview` and exactly `https://api.openai.com/v1/responses`. At preparation and acceptance the caller must supply the freshly verified workspace ID, current consent, policy and access facts. The gate replaces the supplied workspace consent flag with the result of checking the original lease. Default policy remains disabled.

Supply the current `Authorization` and catalog at both stages. Authorization starts inactive. Call `begin` on every verified authorization or replacement and `revoke` on invalidation. Each generation has a distinct in-memory identity. Pending work holds only a weak reference to that identity, so even an equally eligible replacement cannot inherit the response. No account identifiers or credentials are needed. The gate relies on the caller to report changes and supply fresh access and catalog evidence for that generation. It cannot independently detect stale facts or measure catalog age.

The catalog must contain exactly one entry for `gpt-6.1-sol` with visibility `list` at preparation and acceptance. Response snapshots must identify that exact model. Missing, hidden or duplicate catalog entries and mismatched snapshots block release.

`prepare` consumes one lease, checks policy, delegates selection and catalog validation to the provider and checks the prepared POST destination. The request body contains private selection text. Keep it local and never log it. The accompanying `Pending` borrows the original source and request ID. Feed synthetic stream bytes through `push`. Cancel or drop pending work on invalidation, including a selection change that later returns to the same text.

At clean end of input, `accept` consumes the pending request. It rechecks consent and policy, compares the complete current selection including source, first line, request ID, revision and UTF-16 range, and checks the completed candidate's request ID, revision and range. The returned candidate still requires editor evidence and schema validation before display. The caller owns workspace and file verification, unique request IDs, and coordination of current state with cancellation and result use.

There is no IPC, transport, account lookup, persistence, billing fallback or dispatch. Run `cargo test --locked --offline --lib explanation_gate::tests` for synthetic cases.

Run `cargo test --locked --offline --test offline_explanation` for the public library integration test. Two requests share the same synthetic block, revision and UTF-16 range. The test checks the prepared request against the fixture, delivers completed Responses events in reverse order and supplies the latest request ID at acceptance. Only the newer answer passes. The caller tracks that ID. The Rust test uses the response shape from `../src/intelligence/explanation.ts` and runs without a webview or provider connection.

## OpenCode Go session and reviewed selections

OpenCode controls plan limits and charges. **Use balance can incur extra charges**, even if a recent meter showed remaining usage. Show the [OpenCode controls](https://opencode.ai/docs/console/go/#usage-beyond-limits) and require acknowledgment before connecting. Under [decision 05a](../../../DECISIONS.md#05a--provider-managed-subscription-billing), Glimpse uses the Go endpoint only, never changes account settings, switches providers or retries through a separately paid API.

- `go_status()` returns `{connected:boolean,sessionId:string|null,route?:"cli"}` locally. Only CLI sessions include the route field. This reports a session in memory. It makes no claim about current allowance or permission to send. The static `explanation_preflight` remains separate and grants nothing.
- On explicit action reserve one operation locally with `go_begin({kind:"connect"})` or `go_begin({kind:"explain",sessionId,requestId})`. The returned `attemptId` is a single-use UUID. A new reservation supersedes an unused one. Running jobs reject new reservations with `busy`. If dismissed or aborted before the ID arrives, cancel again when it arrives and skip the async command.
- `go_connect_cli({attemptId,billingAcknowledged:true,archiveAcknowledged:true})` checks for an installed OpenCode executable without sending source. On Unix the first approved request runs the CLI with an isolated working directory, restricted permissions and a 120-second deadline. The client uses the existing login and may retain an archived transcript. Disconnect does not erase that history.
- `go_connect({attemptId,key,billingAcknowledged:true})` checks the model catalog and usage with the supplied Console key. It returns the same status shape with a fresh UUID. No source is sent during connection. Disconnect before changing keys.
- `go_explain({attemptId,sessionId,id,path,relativePath,approved:true,privacyApproved:true,selection})` requires explicit approval of one complete, saved selection and fresh acknowledgment of workspace, privacy and regional permission to share it. Include `route:"cli"` only for a local CLI session. Use the current workspace grant ID, active absolute path and exact workspace-relative path. The selection contains `{requestId,revision,from,to,firstLine,source,complete:true}`. Use four random decimal u32 components joined by hyphens for each new request ID. Offsets are zero-based UTF-16 with an exclusive end, lines are one-based and source uses LF. The limits are 128 KiB UTF-8 and 128,000 UTF-16 units. The result is the original validated explanation JSON string. Recheck the editor target before displaying it.
- `go_cancel({requestId})` cancels a matching reservation or running job. Call on edits, file or workspace changes, dismissal and superseding requests. Unmatched IDs are ignored. A cancelled reservation cannot start even if its command arrives later.
- `go_disconnect()` cancels current work, invalidates consent and authorization, and releases the connection. Use `go_disconnect({attemptId})` on pending connect cleanup, including late completions. It revokes only that connection attempt or the session it established. Cancellation suppresses late results but cannot recall bytes sent or undo charges. Blocking HTTP may take until timeout to unwind.

The Console key and billing acknowledgment grant no model access or privacy approval. After successful catalog and usage checks, `model_request_allowed` records local eligibility to attempt the selected model. Only OpenCode can confirm model permission at inference. OpenCode decides whether the request is covered, accepted or charged. A refresh clears prior eligibility before fetching both records again. Failure leaves access denied.

Privacy approval records the user's explicit choice to share one reviewed selection. It does not certify the provider's privacy practices or account settings. Connection alone leaves privacy undecided. The job clears privacy approval and workspace consent on completion, failure or cancellation. Disconnect invalidates the session and clears both immediately.

One job runs at a time. The native key is held in a zeroizing string until its last reference drops. No key, source or response is persisted by the bridge. IPC and transport can have transient copies. Disconnect does not revoke the Console key at OpenCode. UUID and zeroize are MIT or Apache-2.0 licensed.

The native review verifies the opening grant, identity, exclusions, generation and exact saved bytes using bounded reads outside the session locks. Editor coordinates normalize CRLF and CR to LF. Only the renderer knows about unsaved editor changes and block identity, so it must only submit the clean, explicitly reviewed selection and cancel on changes. The native comparison cannot prevent writes after a check.

Each request refreshes catalog and usage for the original session. The gate checks current evidence, lease and selection before sending and on return. An expired observation (60 seconds), rejection or cancellation can discard a response after submission. The request includes selected source, request ID, revision, UTF-16 start and end offsets, instructions, response schema and model options sent to `qwen3.8-flash` at `https://opencode.ai/inference/go/anthropic/v1/messages`. No filenames, paths, neighboring files or attachments are added. Selected text may itself contain identifying information. A fresh exhausted meter alone does not decide whether OpenCode will accept an approved request under Use balance. An HTTP 429 stops the operation with `limit` and no retry or fallback. HTTP 401 and 403 during metadata refresh or inference invalidate the affected session and return `invalid_key` for Console key and model permission guidance, without inferring a quota failure. Other failures use fixed codes `disconnected`, `busy`, `cancelled`, `invalid_key`, `approval_required`, `unavailable`, `stale`, `invalid_selection` and `invalid_response`.

Run `cargo test --locked --offline --bin glimpse go_request` and `cargo test --locked --offline --lib go_gate::tests` with synthetic responses and disposable workspace files.

## Selection privacy checks

Both offline explanation gates reject recognized private-key headers and check quoted assignments to `password`, `apiKey`, `accessToken`, `refreshToken` and `clientSecret`. Names match case-insensitively. Two-word names also accept a single underscore or hyphen between words. Generic `token` and `secret` fields and longer identifiers such as `clientSecretHint` do not trigger this check.

For a recognized assignment using `=` or `:`, a single quote, double quote or backtick must close on the same line. An unfinished edit or the opening line of a multiline template is blocked even if the value so far looks empty or resembles a reference. A closed value is blocked unless its trimmed contents are empty or consist entirely of a recognized simple reference such as `$fixture` or `${fixture.value}`.

Rejection happens before constructing a pending request. ChatGPT returns `Preparation(InvalidSelection)` and OpenCode Go returns `InvalidSelection`. Neither error contains the selected source. Selecting just a neighboring eligible block still prepares that block alone.

This line-based heuristic can flag comments and examples. It can miss other names, indirect assignments, unquoted values and assignments whose opening quote is on a later line. It does not inspect the surrounding file, redact accepted text or guarantee that a selection is safe to share. Review the exact selection and keep prepared bodies private.

Run `cargo test --locked --offline --test selection_privacy` for synthetic public-gate regressions.
