# Glimpse

Open some code, highlight a part, and see what it does in plain words beside a picture of what happens.

**Preview** · [Desktop](apps/desktop/README.md) · [Terminal](apps/terminal/README.md) · [Decisions](DECISIONS.md) · [Third-party credits](THIRD_PARTY.md)

![Glimpse with a folder on the left, a TypeScript file in the middle and a picture of what the code does on the right](docs/desktop-preview.png)

## Try the desktop app

With Node 24.24.0, npm 11.21.3, Rust 1.96.0 and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) installed, run these commands from the repository root.

```sh
cd apps/desktop
npm ci
npm run tauri:dev
```

Choose **Open a folder** and pick `apps/desktop/tests/fixtures/atlas-api`, a tiny sample project.

1. Open `src/session.ts` and click inside `validateSession`. The panel shows what uses it, each check in order, the answer, and what it relies on.
2. Switch to **In-depth** to add the exact line of code to every step. Point at a step to light up its line.
3. Choose `middleware.ts` under **Used by** to go there. **Back** returns to where you were.

You can also use it as a full code editor, with errors as you type, suggestions, renaming across files, search and replace, Git and a terminal. [What it can do and its shortcuts](apps/desktop/README.md). Glimpse tells you when a file changes on disk and never drops unsaved edits without asking.

### How explanations work

For JavaScript, TypeScript, Python, Rust, Go, Java, C, C++ and PHP, Glimpse reads the code on your computer and draws what it does without an account or a connection.

For fuller explanations, or other languages, connect an AI service in **Settings**. Use OpenCode Go or any service that supports the OpenAI chat format, including a model on your own computer. Your provider may charge for requests.

Nothing is sent until you allow the open folder or file. Glimpse then sends the code you ask about, its file name, and the names and lines it connects to. It refuses files with names that suggest secrets and code that looks like it contains a password or key. That check catches common patterns, not every secret. On macOS the API key is kept in your Keychain. Elsewhere it lasts until you close the app.

## Read a file or folder in the terminal

With Rust 1.96.0 installed, run this from the repository root.

```sh
cargo run --locked --manifest-path apps/terminal/Cargo.toml -- tests/fixtures/reader/session.ts
```

Pass a directory such as `tests/fixtures/reader` to browse. Press **Enter** to open a file and **q** to return to the same selection.

For JavaScript, TypeScript and Python, press **1–4** to change reading levels, **[** or **]** to move between symbols, **f** to fold or expand a function, **c** to list local callers, **d** to follow a direct call and **u** to return. Type `:42` and press Enter to jump to line 42. Press **/** to search, **n** to find the next matching line and **q** to quit. The read-only viewer supports interactive Unix terminals. Redirected streams and other platforms get numbered plain text. Both clients use the same [Rust source reader](crates/core/README.md).

## Earlier browser prototypes

### Editor study

Open [the CodeMirror study](prototypes/editor/index.html) locally. Click a summary to reveal the code, use the dots for an explanation and open **Flow** to follow a dependency. Edits stay in memory. Use **Export** to download the current file. [Test instructions](prototypes/editor/README.md).

### Original reading flow

Open [index.html](index.html) from a local copy in a browser. No build, provider account or API key is required.

1. Select **Validate session**. Press **1** through **4** to move from an outline to the implementation.
2. Switch to **Trace**, select **readCache**, then open its source. Use **Back** to return.
3. Compare the missing-session check with the call that decodes JSON. Can you tell which failure the guard handles and which it lets through?

The first prototype explores navigation. Its layout and branding predate the [current design brief](docs/DESIGN.md) and [Nocturne](brand/nocturne/Nocturne.svg), the current mark.

## Engineering question

How can an editor hide implementation details without making it easy to delete code you cannot see?

The editor study uses the same document for reading and editing. Selecting across a fold should expose the affected lines before a destructive edit. A delayed explanation should never move the caret or change the undo history. The browser checks will need repeating inside Tauri 2.

## Project notes

- [Decisions and alternatives](DECISIONS.md) — what is settled, what is proposed and what would change the recommendation
- [Architecture](docs/ARCHITECTURE.md) — proposed repository layout and boundaries
- [Product specification](docs/PRODUCT.md) — reading, editing, agents, Git and personalization
- [Feature tracker](FEATURES.md) — terminal status and the history of the earlier desktop app
- [Roadmap](docs/ROADMAP.md) — how each increment will be checked

## Feedback

For a useful design report, include the file or sample block, the keys you pressed, what you expected to remain visible and where you lost your place. Use a minimal example that contains no private code.

## Development process

The maintainer sets product direction and reviews the trade-offs. AI assistance has been used for prototyping, implementation, testing, documentation and research. Proposed designs and performance targets remain unverified until an implementation and reproducible check are available.
