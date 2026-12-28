# Glimpse Desktop

A single-file editor built with Tauri 2, React, TypeScript and CodeMirror 6.

## Run

Use Node 24.24.0 (see `.nvmrc`), npm 11.21.3, Rust and the [Tauri 2 platform prerequisites](https://v2.tauri.app/start/prerequisites/). The native commands require the Core project in `apps/desktop/src-tauri`. From the repository root, run

```sh
cd apps/desktop
npm ci
npm run tauri:dev
```

The local CLI merges `dev.config.json` to start Vite on `http://localhost:1420`. Leave the port free. Running `npm run dev` by itself previews the startup screen in a browser. Native file access requires Tauri.

Open a local file with **⌘O** on macOS or **Ctrl+O** elsewhere. Edit and save with **⌘S** or **Ctrl+S**. Opening another file or closing the window prompts before discarding unsaved changes. Canceling the picker keeps the current buffer. There is no automatic recovery after a forced quit.

When a save fails, the editor keeps your text. If another program changed the file, copy your edits somewhere safe, reopen the disk version and reconcile the changes manually. Retrying uses the last confirmed disk text and cannot force an overwrite.

## Build and test

Run these commands in `apps/desktop`.

```sh
npm run build
npx playwright install chromium
npm test
npm run tauri:build
```

- `npm run build` type-checks the frontend and builds `dist`. The Tauri configuration should use `frontendDist` of `../dist` and the dev URL above.
- `npm test` launches isolated Chromium with the real editor and simulated Tauri IPC. It checks shortcuts, save races, conflicts, cancellation, reopening the same path and window close handling.
- To run the editor’s separate tests, install the study’s test dependencies with `npm ci --prefix ../../prototypes/editor`, then run `node --test src/editor/Editor.test.mjs`.
- `npm run tauri:build` runs the frontend build before the native release build. Append `-- --no-bundle` for an executable without installers.

## Native integration check

The main window needs Tauri event listen/unlisten and window destroy permissions for close requests. The shell calls `open_file` without arguments and expects `{ path, text }` or `null`. It calls `save_file` with `{ path, original, text }` and expects the backend to reject a changed original.

Use a disposable file. Save an edit, verify the disk contents, then type another edit and change the file externally. Save again and check that the external text stays on disk and the local edits remain visible. Cancel a window close, then reopen the file with explicit discard and check that undo cannot restore the previous buffer.
