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
