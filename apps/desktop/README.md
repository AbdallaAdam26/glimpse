# Glimpse Desktop

Explorer on the left, code in the middle, explanation on the right. Built with Tauri 2, React, TypeScript and CodeMirror 6.

## Run

Use Node 24.24.0, npm 11.21.3, Rust 1.96.0 and the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
npm ci
npm run tauri:dev
```

`npm run tauri:build` makes the app. `npm run dev` shows the interface in a browser, where files can't be opened.

## Shortcuts

Use Ctrl in place of ⌘ on Windows and Linux.

| Action | Keys |
| --- | --- |
| Open a folder | ⌘O |
| Find a file | ⌘P |
| Find text in all files | ⌘⇧F |
| Find and replace in this file | ⌘F |
| Fold, unfold | ⌥⌘[, ⌥⌘] (Ctrl+Shift+[, ] elsewhere) |
| Explain with AI | ⌘E |
| Save | ⌘S |
| Explorer, explanation | ⌘B, ⌥⌘B |
| Back, forward | ⌃-, ⌃⇧- |
| Settings | ⌘, |

## How it fits together

| Folder | What it does |
| --- | --- |
| `src/main.tsx`, `src/useDocument.ts` | The window, and the open file with its saving and history |
| `src/shell` | Home, explorer, search and settings |
| `src/code` | The code view and its colors |
| `src/explain` | The panel. `local.ts` and `plain.ts` turn parsed facts into sentences, `picture.ts` reads what a block does from its syntax, `story.ts` puts it in words, and `PictureView.tsx` with `drawings.tsx` shows it as numbered steps, `CodeMap.tsx` lists the steps when there is no picture, `FitMap.tsx` shows what calls a block and what it uses, `ai.ts` asks for more |
| `src/editor`, `src/context` | Local analysis of JavaScript, TypeScript, Python and Rust |
| `src-tauri` | [Files, folders, search and AI requests](src-tauri/README.md) |

The interface is dark only and uses no accent color. The code is the one solid pane, and the explorer and explanation sit directly on the glass. The code keeps its syntax colors.

## Limits

- Local explanations cover JavaScript, TypeScript, Python and Rust. Other languages get highlighting where available, and need AI to be explained.
- Pictures are drawn only when every step of a block is understood. That covers lookups, comparisons, checks and `for…of` loops in JavaScript and TypeScript, and simple checks in Python and Rust. Everything else gets written steps. Names come from the code, and values are examples.
- "Used by" covers this file and direct imports within the open folder. For Python and Rust, that means files next to each other. Code reached through re-exports can be missing.
- The explorer leaves out ignored files, hidden files and names that suggest secrets, such as `credentials.json`.

## Test

```sh
npm run build
npm test
```

`tests/app.test.mjs` runs the built app in Chromium against a stand-in for the desktop side. `tests/analysis` checks the local analysis. Run `npx playwright install chromium` once first.
