# Glimpse

Explore a codebase at different levels of detail, from a one-sentence description of a function to the exact lines behind it.

**Preview** · [Desktop](apps/desktop/README.md) · [Terminal](apps/terminal/README.md) · [Feature tracker](FEATURES.md) · [Third-party credits](THIRD_PARTY.md)

![Glimpse showing the bundled TypeScript session example, per-function summaries and the two branches of requireAuth](docs/desktop-preview.png)

## Try the desktop reader

Glimpse runs local syntax analysis for JavaScript, TypeScript, Python and Rust. The desktop preview uses Tauri 2 and Rust with React and CodeMirror 6. The screenshot shows the desktop interface running in Chromium with the [bundled sample](tests/fixtures/reader/session.ts). The desktop app also supports reviewed OpenCode Go requests and local Git comparisons.

With Node 24.24.0, npm 11.21.3, Rust 1.96.0 and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) installed, run these commands from the repository root.

```sh
cd apps/desktop
npm ci
npm run tauri:dev
```

Choose **Explore sample**. You can follow the full example without opening a personal project or connecting an account.

To move between files, choose **Open folder**, then open a file. In a wide window, press **⌘B** on macOS or **Ctrl+B** elsewhere to show Project files. Filter the current folder, use the arrow keys to move between entries and press Enter to open a file. Escape clears a filter or returns focus to the editor.

1. **Trace a request.** Press **F8**, choose **Previous block** to reach `requireAuth`, then **Diagram → Flow**. A missing cookie leads to `false`. Otherwise the function calls `validateSession`.
2. **Follow a dependency.** Switch to **Call path** and hover over `readCache` or focus it with the keyboard. Press **Enter** to inspect its source, then **Back** to return.
3. **Change the expiry rule.** Choose **Edit copy**. In `validateSession`, change `expiry > now` to `expiry >= now`. In Context, switch to **Evidence** if needed and open **Changes from original**. A session expiring exactly now passes the new comparison. **Reset** discards the temporary copy after confirmation.

For your own code, open a file or folder and press **F8** inside a function. Use the search icon in Context to find a block by name or behavior. **Strengths** and **Trade-offs** link observations to source lines when the parser recognizes a supported pattern. See the [desktop guide](apps/desktop/README.md) for editing, local history and settings.

### Personalize the reader

Open **Reading** to search settings or jump to a section. Choose **Appearance** to preview a palette before applying it. On smaller screens use the palette menu. **Connections** manages OpenCode Go independently of the selected file.

### Compare a file with Git

Open **History → Git → Compare with HEAD** in a standard local checkout. The comparison includes unsaved editor changes. It leaves your index and working tree untouched.

### How explanations work

The summaries, diagrams and line links in the sample run locally. For a saved workspace block, choose **F8 → Review AI access → OpenCode Go → Connect or review**. [Use the signed-in OpenCode CLI or a session-only Console key](docs/PROVIDERS.md#connect-opencode-go). OpenCode may charge beyond your allowance when **Use balance** is enabled. To use a separate AI tool, open a supported file from a workspace and choose **F8 → Review AI access → Review source**. When available, **Preview AI prompt** shows exactly what you can copy. Copying puts code on your system clipboard. You decide whether to share it. See [manual handoff and privacy](docs/PROVIDERS.md#manual-handoff) for response validation and provider limits.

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

The first prototype explores navigation. Its layout and branding predate the [current design brief](docs/DESIGN.md) and [Silver Folio](brand/silver-folio.svg).

## Engineering question

How can an editor hide implementation details without making it easy to delete code you cannot see?

The editor study uses the same document for reading and editing. Selecting across a fold should expose the affected lines before a destructive edit. A delayed explanation should never move the caret or change the undo history. The browser checks will need repeating inside Tauri 2.

## Project notes

- [Decisions and alternatives](DECISIONS.md) — what is settled, what is proposed and what would change the recommendation
- [Architecture](docs/ARCHITECTURE.md) — proposed repository layout and boundaries
- [Product specification](docs/PRODUCT.md) — reading, editing, agents, Git and personalization
- [Feature tracker](FEATURES.md) — prototype evidence and remaining work
- [Roadmap](docs/ROADMAP.md) — how each increment will be checked

## Feedback

For a useful design report, include the file or sample block, the keys you pressed, what you expected to remain visible and where you lost your place. Use a minimal example that contains no private code.

## Development process

The maintainer sets product direction and reviews the trade-offs. AI assistance has been used for prototyping, implementation, testing, documentation and research. Proposed designs and performance targets remain unverified until an implementation and reproducible check are available.
