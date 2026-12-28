# Glimpse native desktop

Run `cargo test --locked` here. For the app, follow [the desktop commands](../README.md). The parent project owns Vite startup and frontend builds. The Tauri configuration has no command hooks.

The native picker grants access to one regular file. A successful open replaces the current grant. Cancellation and errors preserve it. Paths resolve to the selected target, including when opening a symlink. The editor accepts UTF-8 paths and UTF-8 text without NUL bytes up to 16 MiB.

Save checks the original text against the last successful open or save. It locks the file, stages the new text in the same directory, syncs it, checks disk text and file identity, then replaces the file by rename. An external program ignoring advisory locks can still race the final check. Directory write access is required. Replacement preserves permission bits but can change ownership, ACLs and extended attributes. Unix saves reject hard links and set-ID files.
