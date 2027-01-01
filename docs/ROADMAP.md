# Delivery plan and acceptance

> **Earlier design.** This describes plans or features from before the [simpler desktop app](../apps/desktop/README.md). It is kept for reference.

[Specification](PRODUCT.md) · Proposed order. The [tracker](../FEATURES.md) owns delivery status. Each increment requires a focused test, one failure case, an actual workflow demonstration and an updated tracker before it closes.

| Step | Deliverable | Evidence needed to proceed |
| --- | --- | --- |
| 0 | Discovery and identity | Discovery consolidated. Silver Folio selected from twelve concepts. |
| 1 | New interactive HTML studies | Same repository and tasks, code-first default, styling controls, real fold-aware editing, compare explanations and a trace. Verify keyboard focus, resizing and delayed responses. |
| 2 | Technical experiments | Validate CodeMirror 6 inside Tauri 2 on hidden ranges, IME, terminal parity, undo, latency and accessibility. Record reasons and pin the chosen toolchain. |
| 3 | Offline vertical slice | Both clients open a real folder, navigate a symbol, change density and return. Test malformed, ignored, large, binary and unsupported files. |
| 4 | Comprehension | Local index, notes, connections, fake provider then authorized provider, budget and context preview. Verify empty or partial data and cancellation. |
| 5 | Editing | Safe fold edits, multiple cursors, diagnostics, saving, restoration and recovery. Prove unrelated bytes survive a failed operation. |
| 6 | Local Git and review | Partial staging, commit inspection, branch and worktree isolation, conflict rehearsal and undo. Use disposable repositories. |
| 7 | Agent supervision | Start with a single reviewed patch. Exercise independent and coordinated teams under contention, cancellation and quota exhaustion. |
| 8 | Hosting | Test GitHub review, issue, CI, branch and push workflows with mocks, then a permitted sandbox. Local use works without authentication. |
| 9 | Release preparation | Verify customization, accessibility and portability throughout. Audit dependencies and licenses, choose the project license, document building, testing, contribution, privacy and recovery. Publication requires separate authorization. |

## Measurement plan

The earlier terminal targets are hypotheses. Measure release builds on documented hardware using cold and warm runs separately. Record p50 and p95 response times, peak memory and fixture sizes. Start with a small source file, a large generated file and a many-file repository. Trial terminal goals are first visible frame under 100 ms, keyboard feedback under 16 ms, cached result under 20 ms, idle CPU below 1% and typical viewer memory below 100 MB. Measure desktop and external processes separately. Do not report these goals as achieved.

Use the same reading task after each design change. If people repeatedly close panels, miss a hidden edit or mistake generated text for source, change the interaction before adding scope. Keep historical prototypes available for comparison.
