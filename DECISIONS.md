# Glimpse engineering decisions

[Project overview](README.md) · [Architecture](docs/ARCHITECTURE.md) · [Delivery evidence](FEATURES.md)

A decision records a constraint, the choice it led to and its cost. **Accepted** means the product direction is agreed. **Proposed** means a recommendation awaits a decision. **Open** identifies an unresolved question. Implementation is tracked separately. Preserve earlier reasoning when replacing a decision and link its successor.

| ID | Decision | State |
| --- | --- | --- |
| 01 | Desktop and terminal with Git inside Glimpse | Accepted |
| 02 | One repository and a small shared Rust core | Proposed |
| 03 | Desktop shell | Accepted · Tauri 2 |
| 03a | Desktop editor engine | Accepted · CodeMirror 6 |
| 03b | Interactive diagram experience | Accepted design, renderer open |
| 04 | Source ownership, fold safety and undo | Proposed |
| 05 | Subscriptions and budgeted API access first | Accepted |
| 05a | Provider-managed subscription billing | Accepted |
| 06 | Public personal project with visible evidence | Accepted direction, publication pending |

## 01 · Desktop and terminal with Git inside Glimpse

**Reason.** A reader following a caller should be able to inspect the change that introduced it and return to the same source. Terminal access matters for keyboard-driven work. Desktop space enables diagrams, richer typography and side-by-side review.

**Trade-off.** A desktop-only product would reduce test coverage needs. A separate Git client could be released independently but would need a handoff for selection, history and review state. Integrated Git increases the surface area of the editor. Keep it hidden until requested and deliver the offline reading flow first. Both clients preserve source locations. They need not draw identical controls.

**Check.** Follow a reference and return on each client. Later repeat through a Git diff and verify both source range and local changes survive.

## 02 · One repository and a small shared Rust core

**Recommendation.** One repository with a Cargo workspace for Rust packages. Each client owns platform input and drawing. A library holds document revisions, source ranges and reading rules. Add a package only when it has a real boundary and a working consumer. See the [proposed tree](docs/ARCHITECTURE.md).

**Benefit.** A folding rule and both client tests can change in one pull request. Separate repositories would require version coordination before the interface is stable. A shared library needs no background service.

**Cost.** Contributors may need more than one toolchain. Keep the core independently testable without a GUI, credentials or network. A shared library alone cannot synchronize unsaved buffers across processes. Consider a service only if simultaneous live editing across clients becomes essential.

**Revisit if** the desktop editor must retain a separate authoritative document to support responsive native typing. Share source semantics even if buffer ownership changes.

## 03 · Desktop framework and editor component

A framework supplies windows, events and rendering. An editor component handles selections, composition, scrolling, layout, folds and undo. A successful framework demo does not establish that its editor can safely mix compressed source and commentary.

**Product criteria.** Keep source editing reliable, make rich responses and interactive previews feel integrated, and deliver quickly with mature, maintained components. Compare upgrade risk, ecosystem support, accessibility, performance and the amount of application code we must maintain. Dependency count and language count are diagnostic information. Neither decides the outcome.

**History.** The initial recommendation paired Tauri with CodeMirror for folded summaries and web visuals. A dependency review identified an existing Rust editor in GPUI Kit. This corrected an incomplete comparison, but the subsequent Rust-first recommendation gave excess weight to using one language. It is superseded. The editor was selected separately in record 03a.

**Accepted desktop decision.** Use Tauri 2 with system WebViews. It lets Glimpse reuse mature browser rendering libraries and keep local operations in Rust. Accept the cost of testing platform-specific rendering and a versioned IPC boundary. Tauri 3 was in alpha at decision time. Revisit only for a demonstrated compatibility or product need. See the [v3 migration guide](https://v3.tauri.app/start/migrate/from-tauri-2/).

## 03a · Editor and rich response components

**Accepted decision.** Use CodeMirror 6 as the single desktop editor in Tauri 2. The goal is a fast, restrained editing experience with Zed-inspired interaction. Its supported decorations, folds and transaction filters let Glimpse display summaries and intercept destructive edits without maintaining a custom editor or a second editable copy of the source. Monaco provides more conventional IDE functionality by default. We accept the extra work of integrating language services and diff views in return for direct control over source presentation. Revisit if accessible folding or source safety requires unsupported internals.

**Alternatives considered.** Reuse mature components when they satisfy the user workflow without extensive forks. Reserve custom engineering for semantic compression, evidence linked to source revisions, stable reading position and safe edits across hidden ranges.

| Layer | Candidate | Benefit for Glimpse | Cost or reason to reconsider |
| --- | --- | --- | --- |
| Editor | CodeMirror 6 | Replace a displayed range with a summary widget and keep the original text available for editing. | Glimpse must integrate language features and protect hidden edits. |
| Editor | [Monaco](https://github.com/microsoft/monaco-editor) | Reuse familiar editing and diff capabilities from the VS Code editor. | Test whether custom summaries and inline review fit its public APIs. |
| Responses | Existing Markdown and diagram renderers | Reuse text layout, formatting and graph rendering. | Safe rendering, keyboard traversal, source navigation and revision checks still belong to Glimpse. |
| Desktop | Tauri 2 | Reuse web components and call a shared Rust core for local operations. | IPC, two toolchains and variation between system WebViews. |
| Desktop | [Electron](https://www.electronjs.org/docs/latest/) | The same web editor can run on a bundled Chromium version across platforms. | Ship and maintain the runtime, measure packaging overhead and plan how shared services connect. |
| Native alternative | GPUI and GPUI Kit | Rust editor with folding, selections, decorations and display mapping. | Verify inline summaries, rich interactive responses, accessibility and the cost of adapting to API changes. |
| Native alternative | Swift, AppKit and TextKit 2 | Native macOS text services and conventions. | Another desktop implementation for other platforms. |
| Native alternative | Iced | Explicit state transitions and a multiline text widget. | Experimental framework and uncertain effort for advanced editing and diagrams. |

**Validation.** Use the [CodeMirror prototype](prototypes/editor/index.html) with the authentication fixture and simulated response. Render a formatted explanation and an interactive call diagram. Activate a node, edit the target, return and undo. Check focus, accessible labels, stale responses and source integrity using record 04. An isolated preview must never inherit workspace privileges.

**Narrow feasibility result.** In an isolated CodeMirror view 6.44.5 experiment in Playwright WebKit and Chromium, a replacement widget hid three lines including an emoji. With a selection spanning that widget, Backspace removed the hidden text by default. A transaction filter instead revealed the lines and kept the text and selection. The second Backspace applied the deletion and one undo restored the original string. This supports trying CodeMirror first. It does not establish safe handling of paste, multiple cursors, composition, programmatic edits or all bypass paths. Monaco has only had an API review. Repeat this check in the eventual Tauri harness before releasing the editor.

Validate the resulting view inside Tauri 2 on target WebViews. Consider Electron if WebView differences impose significant cost. Reconsider native rendering if the web clients fail interaction or performance checks. Record integration effort, custom workarounds, maintenance and upgrade risks, tested platforms, dependency footprint and measured resource use. No comparative performance or stability claims have been established.

**Framework references.** [Tauri process model](https://v2.tauri.app/concept/process-model/) and [system WebViews](https://v2.tauri.app/reference/webview-versions/), [CodeMirror decorations](https://codemirror.net/docs/ref/#view.Decoration), [GPUI](https://docs.rs/gpui/latest/gpui/), [GPUI Kit base editor](https://gpui-kit.com/base/primitives/editor/), [Apple TextKit 2](https://developer.apple.com/videos/play/wwdc2021/10061/), [Iced](https://github.com/iced-rs/iced) and [its text editor](https://docs.rs/iced/latest/iced/widget/text_editor/index.html).

## 03b · Interactive diagrams

Adopt the [flow study](prototypes/diagrams/index.html) for inline Glimpse explanations. A consistent SVG presentation makes a path explorable without filling the editor with commentary. Reserve detailed explanations and source excerpts for explicit interaction. The cost is maintaining layout, focus and source mapping as results arrive. Reuse an existing graph layout engine if it meets the [interaction and accessibility criteria](docs/INTELLIGENCE.md#interactive-diagrams--approved-response-design). The same response component must work independently of the chosen desktop editor.

## 04 · Source ownership, fold safety and undo

**Invariant.** A summary is presentation. It must never be serialized into a file, silently consume hidden text or create an undo entry when it arrives.

**Proposed experiment.** Start with the editor owning the active text buffer and undo history. Share revision-tagged snapshots with the reading logic. Apply an accepted patch as one editor transaction after verifying its base revision. Do not maintain two writable histories. A Rust UI avoids a WebView bridge but still needs stale-result checks. If a web editor is tested, also verify that typing does not require a blocking round trip to Rust.

**Failure example.** A user changes a line containing an emoji while an explanation of the previous revision is in flight. A JavaScript UTF-16 offset used directly as a Rust byte offset can target the wrong character. Test round trips across emoji, combining marks and CRLF. Drop stale results. Never infer a source range from a displayed row number.

**Pass conditions for every candidate**

1. Use the same authentication fixture and a long generated file. Switch densities, reveal and refold nested blocks and return from a dependency.
2. Select across hidden lines. Reveal the entire affected range before deletion. Undo once and recover the exact previous bytes. Copy source without generated text.
3. Compose text using an input method, navigate by keyboard and confirm the folded range is announced by a screen reader. Deliver a stale reply during typing. Check the caret and selection.
4. Record OS, hardware, build mode, fixture size, sample count, input latency distribution and total memory across processes. Report failed and untested cases alongside results.

No desktop candidate has passed these checks yet. If a candidate loses user data or cannot support accessible navigation, fix that before comparing speed or appearance.

## 05 · Subscriptions and budgeted API access first

Use eligible, explicitly connected accounts and user-approved API spending. Local inference and automated routing are deferred. This keeps the initial provider surface smaller and makes costs easier to follow. The trade-off is that offline use initially has structural navigation and existing notes without fresh model explanations. Test quota exhaustion against [decision 05a](#05a--provider-managed-subscription-billing).

## 05a · Provider-managed subscription billing

**Accepted.** The provider enforces the plan, limits and any account-level overage settings. At connection, explain that provider settings can permit extra charges and link to those controls. Glimpse does not need proof of a zero-dollar cap or permission to read billing policies.

Glimpse sends only the approved selection to the chosen provider and model. If the provider rejects the request for quota, stop and show the limit. Never switch to a separate paid API or change account settings automatically. Separately configured API budgets still apply.

**Trade-off.** Users manage spending in one place. Glimpse cannot promise that an accepted request will fall inside the allowance. This supersedes the zero-overage prerequisite in the [original Go investigation](docs/OPENCODE-GO.md). The current adapter remains offline pending implementation.

## 06 · Public personal project with visible evidence

Glimpse is intended to be a free public project maintained under a personal account. Keep the README honest about maturity. A searchable history of small changes and reproducible failure cases is more useful than speculative benchmark claims.

**Proposed workflow.** Keep main usable. Open a small issue for a user-visible problem, link a short-lived branch and record the trade-off, evidence and remaining risk in the pull request. For a visual change include a before-and-after capture. Add automated checks when real runnable targets exist. Publish release notes for tested milestones.

**Before publication.** Choose a license, check asset and dependency terms, review tracked files and personal identifiers, verify a fresh checkout and confirm the account and visibility. Never include local credentials, provider transcripts or third-party comparison assets. Publication and a push require a separate explicit action.

## Simpler desktop app · 2026-12-31

**Decision.** The desktop app is three parts: an explorer, the code, and one panel that explains it. Reading comes first, with light editing. Reading levels, themes, profiles, notes, pins, checkpoints, Git comparison and manual AI handoff are removed.

**Why.** The features competed with the one thing people open Glimpse for. One map that pairs each picture with a sentence replaces separate diagram, evidence and relationship views, so casual and technical readers share the same structure.

**Explanations.** Local parsing always works and is free. An AI service adds plain writing after the reader allows a folder or file. A trained model was rejected because it would cost more to build and run without being more accurate.

**What would change this.** A request to replace a full editor. That needs language servers, tabs, a terminal, Git, debugging and extensions, each worth its own decision.
