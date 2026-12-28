# Glimpse

Explore a codebase at different levels of detail, from a one-sentence description of a function to the exact lines behind it.

**Stage — interactive design prototype.** The current HTML demo uses sample TypeScript and prewritten commentary. The desktop editor, terminal client, live model integrations and Git tools are planned.

## Try the editor

Open [the CodeMirror study](prototypes/editor/index.html) locally. Click a summary to reveal the code, use the dots for an explanation and open **Flow** to follow a dependency. Edits stay in memory. Use **Export** to download the current file. [Test instructions](prototypes/editor/README.md).

## Try the original reading flow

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

The maintainer sets product direction and reviews the trade-offs. AI assistance has been used for prototyping, documentation and research. Proposed designs and performance targets remain unverified until an implementation and reproducible check are available.
