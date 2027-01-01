# Editing and workspace

> **Earlier design.** This describes plans or features from before the [simpler desktop app](../apps/desktop/README.md). It is kept for reference.

[Specification](PRODUCT.md) · Conventional typing is the default. Offer read-only exploration and optional modal controls per workspace. Trial common Vim motions and text objects before selecting an emulation strategy.

## Desktop decision

Use CodeMirror 6 inside Tauri 2. Favor a minimal, fast Zed-inspired editor. The [working browser study](../prototypes/editor/index.html) is an interaction reference. It does not establish native WebView performance.

- Clicking a summary reveals its editable implementation. Secondary actions offer a source preview alongside the explanation and a proposed edit with explicit review.
- Reading profiles and personal preferences control inline, expanded, margin and temporary intelligence placement. An on-demand mode keeps commentary hidden until requested.
- Plan imports for compatible VS Code themes, snippets and keybindings. Later support compatible language tools and integrations. Report unsupported entries explicitly. Running arbitrary VS Code extensions is outside this decision.

## Source integrity

A document owns its bytes, encoding, line endings, revision and undo history. Views share the buffer and keep separate cursors, folds and scroll positions. A generated summary is never editable source. An edit initiated on a summary reveals the corresponding implementation and gives it focus.

| Event | Expected behavior |
| --- | --- |
| Edit a visible line | Edit normally and keep unrelated folds closed |
| Replace or delete across hidden lines | Reveal affected ranges and preserve selection before accepting the change. A destructive key cannot silently consume hidden code. |
| Multiple cursors intersect folds | Show the union of affected ranges and apply accepted edits as one undo step |
| Source changes during preview | Invalidate the pending range, re-resolve it and require review on ambiguity |
| Undo after formatter or agent | Restore the preceding user buffer with prior unrelated work intact |
| Another program changes a dirty file | Offer compare, merge, save a copy or explicitly overwrite. Never discard either version silently. |

Default to revealing affected source only. Evaluate distinct preferences for expanding a whole function, expanding a section and editing visible lines only. Preserve hidden-range safeguards in every mode.

## Editor capabilities

- Undo, redo, multi-cursor selections, smart pairs, bracket matching, indentation, move or duplicate lines and toggle comments.
- Find and replace with visible counts, previews for broad edits and safe handling of hidden matches.
- Language-server completion, rename previews, definitions, references, actions, diagnostics and optional format on save. Distinguish parser facts from server results. A server failure leaves basic editing available.
- Secondary work includes snippets, macros and project-wide refactoring. Debugging and collaborative editing come later.

## Files, windows and persistence

Support file creation and rename, multiple repositories, preview tabs that pin on edit, explicit pinned tabs, resizable splits on both axes, desktop windows and drag-and-drop organization. Provide an optional integrated terminal. A workspace restores open files, layouts and reading positions. Never rerun commands merely because a session was restored.

Offer manual, idle and focus-change saving. **Trial** manual save with automatic local recovery. Preserve unsaved text separately from durable local revision history. Local history works without Git, supports preview and restore as a new revision, and has visible retention and deletion controls. Keep it out of settings exports. A failed save keeps the buffer dirty, reports the path and offers retry or save as.

**Acceptance exercise** — open CRLF and Unicode fixtures in two splits, edit across a nested fold, undo, simulate disk divergence and recover after a forced restart. Compare source bytes, dirty state and history. Repeat on a read-only file and with the language server unavailable.
