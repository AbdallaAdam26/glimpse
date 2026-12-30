# Desktop design review

Review the combined build against [the design system](DESIGN-SYSTEM.md). Keep items open until a reviewer has used the flow. Record the build, viewport, theme, interaction and remaining issues. Use synthetic files for evidence.

## What a reader should experience

- [x] Launch feels recognizably Glimpse. Silver Folio anchors the empty state. Opening a file gives that space back to the code.
- [x] The filename survives a long path. Saved files stay quiet. Unsaved edits, failed saves and recovery each have a distinct, accessible state.
- [x] The toolbar has an obvious primary action. Secondary controls remain discoverable by pointer and keyboard. Compact layouts preserve the same capabilities.
- [x] Quick Open, Find, definition preview and Back retain the reader’s place. Scrolling, folding and resizing leave the gutter aligned and the active line visible.
- [x] F8 shows one concise explanation first. Strengths, trade-offs and connections expand on demand. The reader can follow a citation and return without losing context.
- [x] Diagrams remain legible after resize. Settings group related choices, preview changes and restore focus on exit.
- [x] The connected Go workflow makes the destination, disclosure and exact selection clear. Connecting alone sends no code. Cancel, retry, quota errors and disconnect leave no stale answer. Manual handoff is visually separate.

## Sign-off

- [x] Compare before and after in Chromium and WebKit at 320 × 540 and a desktop width of at least 1120 px, in both light and dark themes.
- [x] Check text contrast, icon alignment, spacing, corner radii, scrollbars, hover, pressed, disabled, focus, Escape, keyboard return and reduced motion. Check for clipped controls, unintended page scrolling and overlays obscuring the next action.
- [x] Design and an independent reviewer inspect the integrated build. Record unresolved defects, owners and retest results. Distinguish browser fixtures from native desktop checks and simulated replies from live inference.

## Integrated review · 2026-12-29

Design reviewed WebKit and a second reviewer tested Chromium against the production frontend in [the merged build](https://github.com/AbdallaAdam26/glimpse/commit/b3a666befbf6ae6db28947de049cf391bde5a959). Both used light and dark themes at 320 × 540 and 1280 × 800. Chromium passed 72 checks. WebKit recorded 328 frames without unintended page overflow, including additional 320 × 430 diagram checks.

| Owner | Original finding | Retest |
| --- | --- | --- |
| Intelligence | Reopening review implied that no code had ever been shared. Refocusing could discard a result. | The disclosure describes automatic sharing. An unchanged disk check preserves the answer and gates new sends. A confirmed replacement invalidates it. |
| Editor | Folding, shrinking the window or failing to save could hide the active line. | Line 130 stayed visible after folding and resizing with no measured gutter drift. The last line stayed visible through save failure, dismissal and retry. Deliberate scrolling away still works. |
| Desktop | The first relationship fell below the compact panel. Diagram clicks could lose keyboard focus. | The first child and connector are visible. Escape returns to source. |
| Design | Reading lost focus after dismissal. Compact Find showed all replacement controls. | Focus returns to Reading. Compact Find saves 31 px and exposes Replace via button or shortcut. |

Both reviewers approved the tested browser flows. These checks used synthetic workspace data, simulated desktop commands and simulated provider responses. They do not verify native window behavior, assistive technology, live OpenCode account compatibility or billing.

## Native reader and connections

On December 29, 2026, the integrated development build ran in a separate Glimpse window on macOS at 1100 × 760 in dark mode. The walkthrough used the built-in sample and the tracked TypeScript session fixture.

- Opened Reading and expanded OpenCode Go under Connections. Verified that Local CLI was available and dismissed settings without entering a key.
- Opened the sample in Preview, selected readCache, inspected Context and switched the diagram from relationships to Flow. Find revealed the folded expiresAt checks. Edit copy switched to editable Source.
- Opened the tracked fixture with the macOS picker. History → Git reported a match with HEAD. A temporary space at end of file produced one added line. Undo restored Saved and disabled Save. The fixture stayed unchanged on disk.
- The first walkthrough exposed a repeated JSON.parse warning when Trade-offs was expanded. A WebKit regression check at 320 px verified a single warning with its line 18 link intact. The lazy reader loading state now centers its status text.

The live Go check ran through the Rust adapter with a synthetic function. Interface tests simulated provider replies, cancellation and failure. No private file was submitted during the walkthrough.
