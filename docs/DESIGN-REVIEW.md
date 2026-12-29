# Desktop design review

Review the combined build against [the design system](DESIGN-SYSTEM.md). Keep items open until a reviewer has used the flow. Record the build, viewport, theme, interaction and remaining issues. Use synthetic files for evidence.

## What a reader should experience

- [ ] Launch feels recognizably Glimpse. Silver Folio anchors the empty state. Opening a file gives that space back to the code.
- [ ] The filename survives a long path. Saved files stay quiet. Unsaved edits, failed saves and recovery each have a distinct, accessible state.
- [ ] The toolbar has an obvious primary action. Secondary controls remain discoverable by pointer and keyboard. Compact layouts preserve the same capabilities.
- [ ] Quick Open, Find, definition preview and Back retain the reader’s place. Scrolling, folding and resizing leave the gutter aligned and the active line visible.
- [ ] F8 shows one concise explanation first. Strengths, trade-offs and connections expand on demand. The reader can follow a citation and return without losing context.
- [ ] Diagrams remain legible after resize. Settings group related choices, preview changes and restore focus on exit.
- [ ] The connected Go workflow makes the destination, disclosure and exact selection clear. Connecting alone sends no code. Cancel, retry, quota errors and disconnect leave no stale answer. Manual handoff is visually separate.

## Sign-off

- [ ] Compare before and after in Chromium and WebKit at 320 × 540 and a desktop width of at least 1120 px, in both light and dark themes.
- [ ] Check text contrast, icon alignment, spacing, corner radii, scrollbars, hover, pressed, disabled, focus, Escape, keyboard return and reduced motion. Check for clipped controls, unintended page scrolling and overlays obscuring the next action.
- [ ] Design and an independent reviewer inspect the integrated build. Record unresolved defects, owners and retest results. Distinguish browser fixtures from native desktop checks and simulated replies from live inference.
