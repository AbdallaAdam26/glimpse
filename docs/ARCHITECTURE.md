# Repository and architecture proposal

> **Earlier design.** This describes plans or features from before the [simpler desktop app](../apps/desktop/README.md). It is kept for reference.

[Specification](PRODUCT.md) · Tauri 2 and CodeMirror 6 are selected for desktop. Validate native integration and rendering separately. Do not build separate product engines for desktop and terminal.

[Decision record and desktop comparison](../DECISIONS.md)

## Repository layout

Use one public repository rooted at Glimpse. Keep both applications, their shared behavior, tests and release documentation together. A change to folding should be reviewable in the same pull request as its desktop and terminal tests.

Today the directory contains the original HTML prototype, brand assets, specification and tracker. The following is the proposed production layout. Create each directory only when it has a working consumer.

```text
glimpse/
  README.md             Build, test, contribute and find the spec
  DECISIONS.md          Alternatives, trade-offs and evidence
  FEATURES.md           Verified status and gaps
  docs/                 Specification and technical decisions
  brand/                Silver Folio and identity studies
  prototypes/           Versioned HTML studies
  apps/
    desktop/            Windows, text input, accessibility and graphical views
    terminal/           Terminal input, layout and text fallbacks
  crates/
    core/               Documents, revisions, commands and reading state
    languages/          Parsers, symbols and language server adapters
    intelligence/       Context selection, explanations, budgets and providers
    agents/             Tasks, permissions, tool execution and patch review
    git/                Local Git operations, worktrees and hosting adapters
  tests/
    fixtures/           Small repositories, source files and provider responses
    workflows/          Cross-client journeys and offline checks
  Cargo.toml            Rust workspace if the Rust experiment succeeds
  Cargo.lock            Shared dependency resolution
  rust-toolchain.toml   Pinned toolchain
```

Keep the historical root index.html in place until prototype migration. Preserve its links when moving it. Keep the public comparison research and third-party logos outside the app assets.

## Dependency direction

- Desktop and terminal are peers. Each translates platform input into commands and draws the resulting state. Neither depends on the other.
- Core tracks source revisions, selection anchors and the rules for projecting a document into a reading view. Test CodeMirror as the sole undo owner in the desktop client. A view owns its own folds, viewport and focus. Core can run with no network, Git, language server or UI.
- Feature packages consume core types. An adapter returns facts, results or proposed edits against a revision. Core validates edits. Avoid coupling it to a particular model, toolkit, database or host.
- Each application wires up the services it uses. Keep persistence alongside the feature that owns the data until a shared storage boundary is justified. Secrets stay in the OS credential store.
- Shared behavior means the same rules and data formats. Separate running processes do not share live unsaved buffers by default. Detect external file changes and protect unsaved edits.

## First implementation increment

Start with two thin application entry points, a shared core and one fixture. Keep the first parser adapter in a module until another consumer needs the separate languages package. Add the remaining packages with their milestones. Keep unit tests beside their modules and use the shared fixture to exercise both clients.

For a preview-to-source jump, the client sends a density change with the active view and anchor. Core maps the anchor back to the same document revision, updates visible ranges and returns a selection. The terminal draws rows and the desktop renders text. A late explanation can update the annotation only for the matching source revision.

**Exit test** — Open the authentication fixture in both clients without credentials. Move from requireAuth to validateSession, switch representations and go back. Assert equal source ranges and unchanged file bytes. Test IME composition, Unicode width and folding independently before selecting the desktop engine.

## Technical boundaries

| Boundary | Responsibility | Decision test |
| --- | --- | --- |
| Workspace | Canonical document, revisions, dirty state, undo, restore and disk conflict handling | Two views and an external edit preserve unsaved text |
| Structure | Incremental syntax, semantic regions, diagnostics, references and source coordinates | Incomplete TypeScript, JS, Python and Rust still navigate. Plain text always works. |
| Presentation | Map source ranges to visible rows, generated annotations and focus | Collapse and reopen across Unicode edits without changing document bytes |
| Intelligence | Context, requests, budgets, provider capabilities and evidence | Late, partial, denied and offline requests leave the editor responsive |
| Operations | Tools, worker isolation, Git, hosting adapters and review | No silent overlap, publication, privilege increase or destructive retry |
| Persistence | Preferences, local notes, recovery, caches, history and secrets | Restore after a crash and export settings without leaking secrets |

**Candidate stack** — Rust core, Ratatui and Crossterm for terminal, Tree-sitter grammars and optional language servers, ignore-aware file discovery, Git CLI, SQLite for appropriate local state and OS credential storage. Validate CodeMirror 6 in Tauri 2 on input methods, accessibility, line layout and latency. No mandatory background daemon.

**Shared contract** — Each view references an immutable document revision. Each edit names a base revision and exact source ranges. Reject stale edits or rebase only after revalidation. Translate UTF-8 bytes, language-server positions, grapheme clusters and terminal cell widths at named boundaries. Never reconstruct editable text from displayed rows.

**Extension boundary** — Plan for custom tools, MCP, ACP, reusable skills, instructions, prompts, user-defined agents, provider capabilities and community extensions. Declare permissions, expose tool provenance, allow disable and isolate failures. Defer arbitrary plugin loading until the core behavior is stable.

**Open decisions** — Target OS order, storage retention, first live provider, account eligibility, configuration format, Vim depth, distribution, license and cross-client parity. Pin tooling, dependencies and build commands once selected. Use disposable fixtures for all destructive tests.
