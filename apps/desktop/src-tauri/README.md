# Glimpse native desktop

Run `cargo test --locked` and `cargo clippy --all-targets` here. For the app, follow [the desktop commands](../README.md).

## Files

A file must be chosen in the system picker or opened from the current folder. Only that file can be saved. Saving checks that it is still the same file with the same contents, then replaces it in one step. Files must be UTF-8 text up to 16 MiB. The [shared Rust reader](../../../crates/core/README.md) does the reading.

## Folders

Opening a folder replaces the previous one, and every request names the folder it was made for. Links are never followed. `.gitignore`, `.glimpseignore` and the rules in `workspace/policy.rs` hide ignored files, hidden files and names that suggest secrets.

Recent folders are stored in `recent.json` in the app's settings folder. The page opens them by key and never supplies a path.

## AI requests

`explain.rs` decides whether a request may be sent. It must be for the open file, in a folder or file the reader allowed for the connected service. `guard.rs` refuses code that looks like it contains a password or key. It matches common patterns and can't catch every secret.

`service.rs` sends the request over https, or http to this computer only, and does not follow redirects. `reply.rs` drops steps that point outside the code. Permissions are stored in `explain.json` as hashes, without readable paths. The key is kept in the macOS Keychain, or only in memory on other systems, and never returned to the page.
