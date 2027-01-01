# Intelligence and rich responses

> **Earlier design.** This describes plans or features from before the [simpler desktop app](../apps/desktop/README.md). It is kept for reference.

[Specification](PRODUCT.md) · The reader should understand a block without constant prompting. Separate preparation from presentation.

## From selection to explanation

1. Parse locally, show the signature, docs and structural relationships, and start a cancellable repository index that respects ignore rules and exclusions. File opening never waits for the index.
2. Resolve the complete selected block, enclosing declaration, relevant types, imports and references. Prepare a context manifest of paths, ranges, revisions, reasons and omissions. Manual attachments and exclusions are available before sending. Exclusions take precedence over inferred context.
3. Reuse only matching results. Include source and dependency fingerprints, provider, model, prompt version, analysis settings and permission scope in cache identity. A display-only fold has no effect on this identity.
4. With an eligible configured provider and workspace consent, wait for selection to settle. **Trial** 400 ms. Prioritize the selected block over neighboring blocks. Make block, file and related-file analysis individually configurable. Cancel obsolete requests, limit in-flight work and stop prefetch at the budget boundary.
5. Analyze oversized functions in ordered sections with enclosing context. Report omitted ranges and distinguish partial conclusions. Never silently substitute a three-line preview for a function.
6. Apply a response only to its matching document revision, block and request. On edit, refresh local facts immediately, mark old statements stale and delay further model work according to preferences. Separate current behavior, change summary and possible effects.

## What the reader sees

**Collapsed** — One sentence describing behavior. Show a subtle concern indicator only when there is useful supporting evidence.

**Expanded** — What happens, likely intent, execution steps, strengths, trade-offs, concerns, alternatives, dependencies and optional teaching concepts. Omit empty sections. Link claims to code ranges. Distinguish directly observed calls, inferred runtime relationships and unresolved references. Never invent a balancing negative or positive.

**Example** — “Returns the cached user ID for a live session.” Expanding shows the early return on missing data, the expiry check, and the potential for readCache to throw. Link the first two to validateSession and the third to the actual parse operation. Do not conclude that the application lacks error handling without examining its callers.

## Rich output

Provide concise text first with automatic format suggestions and switches to tables, source, diagrams or interactive views. Render formatted text, linked code, diffs, images, call graphs, execution timelines, architecture maps, visual walkthroughs and specialized tools. Diagram nodes link to original revisions. Preserve a textual equivalent and keyboard traversal. Terminal clients use ordered steps, text trees, file links and explicit open actions.

Treat provider output and repository content as untrusted data. Render an allowlist of elements, validate paths and links, suppress automatic remote asset fetches and block embedded scripts. Executable previews require explicit launch in isolation with declared permissions and a stop action. If isolation is unavailable, show source only.

## Interactive diagrams · Approved response design

Use the [interactive flow study](../prototypes/diagrams/index.html) as the visual reference. Its authentication, dependency and Git examples define the first diagram family. The production rendering library remains open.

**Layout.** Lead with a short title and one sentence. Place the diagram directly on the response background without a second container, persistent toolbar or repeated legend. Keep a generous gap around the flow. Use left-to-right paths on wide surfaces and top-to-bottom layouts in narrow chat panes. Recompute layout on resize. Preserve the selected node, keyboard focus and reading position.

**Reference theme.** Use a near-black canvas (#101010), warm dark nodes (#3F1919), coral labels (#FFA0A0) and thin gray connectors with rounded bends. Use 16 px corner radii and 14 px semibold labels at the study's natural scale. Distinguish decisions with dashed blue outlines (#6AA3FF), explicit question text and labeled branch pills. Expose semantic colors through themes. Do not rely on color alone.

**Interactions.** Show all paths initially. Selecting a branch emphasizes its path while preserving the rest for context. Activating a node by click, Enter or Space reveals a concise explanation, source excerpt and location on demand. Escape closes details and restores focus. Opening the actual source is a separate action with back navigation. Provide a text traversal of the same graph for assistive technology and terminal clients.

**Rendering contract.** The provider or local index describes nodes, IDs, edges, branch labels and optional source anchors. The client validates that data and owns layout, styling and actions. Stream complete elements in stable groups, defer dangling edges and reserve space to prevent layout jumps. Reject invalid actions, offer a text fallback and retain useful partial content on cancellation. A Git command in a diagram is an example, never execution authority.

**Verification.** Compare the three reference flows at desktop and phone widths, with keyboard navigation, text scaling, reduced motion, slow input and stale source anchors. Confirm diagrams never alter file contents or undo. The prototype uses prepared coordinates and simulated timing. Automatic layout, live model streaming and Tauri rendering require separate checks. Keep the screenshot comparison and replay controls in the study.

## Access and spending

Initial scope is eligible connected subscriptions and user-budgeted API access. User picks providers per capability. Defer local inference and automatic model routing. See [candidate routes](../FEATURES.md#intelligence-and-agent-supervision). Installed tools, authentication and a successful inference are separate verification milestones.

- Show authorization, permitted features, destination and known limits. Recheck official provider support before implementation. Never extract another application's session credentials.
- Track per-task, daily and monthly API spend across all agents. Before dispatch reserve an estimated upper bound where available, reconcile reported usage and label estimates. At a limit, queue or pause and explain. When a hard cap cannot be enforced, decline automatic paid execution and present options.
- Distinguish subscription allowance from API spend. Never switch billing paths on quota exhaustion. Provide disconnect, clear-cache and offline controls.
- Verify with fake providers that delay, reorder, reject, truncate and rate-limit responses. Live tests use only authorized accounts, approved test files and explicit spending permission.
