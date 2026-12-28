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

**Outline** lists symbols in JavaScript and TypeScript files. Select a name to reveal its declaration and focus the editor. Toggle Outline to give the code more room. On narrow windows the outline starts closed and collapses after a jump.

**History** shows the text replaced by each successful change in this session, newest first. Choose a timestamp to read or copy that version. Close the preview with Escape to return to your current edits. The preview cannot restore or save a revision. Opening another file or quitting clears [session history](src-tauri/README.md#session-history).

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
- `npm test` runs the shell and editor tests in isolated Chromium. Shell tests use the real editor and simulated Tauri IPC to check navigation, read-only history, shortcuts, save races, conflicts and close handling. The editor tests bundle their fixture with the desktop project’s pinned [esbuild](https://github.com/evanw/esbuild) dependency.
- `npm run tauri:build` runs the frontend build before the native release build. Append `-- --no-bundle` for an executable without installers.

## Native integration check

The main window needs Tauri event listen/unlisten and window destroy permissions for close requests. The shell calls `open_file` without arguments and expects `{ path, text }` or `null`. It calls `save_file` with `{ path, original, text }` and expects the backend to reject a changed original.

Use a disposable file. Save an edit, verify the disk contents, then type another edit and change the file externally. Save again and check that the external text stays on disk and the local edits remain visible. Cancel a window close, then reopen the file with explicit discard and check that undo cannot restore the previous buffer.
