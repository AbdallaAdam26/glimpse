# Desktop design review

> **Earlier design.** This describes plans or features from before the [simpler desktop app](../apps/desktop/README.md). It is kept for reference.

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

See the [native workspace walkthrough](#native-workspace-and-project-navigation) for the latest comparison.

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

## Native workspace and project navigation

The Grok Build reference keeps project actions together and secondary tools quiet. PyCharm keeps sibling files within reach while the editor holds the visual focus. Glimpse combines those patterns with its own Silver Folio mark. On macOS, the active window uses the sidebar material behind the chrome. Source text stays on an opaque surface. Other desktops retain their system title bars.

| Reading task | Earlier friction | Current behavior |
| --- | --- | --- |
| Start a session | Detached actions and separate window title space | A single keyboard-accessible action group with shortcuts and a compact Reading control |
| Switch repeatedly between sibling files | Reopen a picker for each switch | Once Project files is open, each visible sibling takes one click. It loads only the requested directory. |
| Review a branch | Panels compete for space | Context temporarily replaces Project files. The expanded flow links back to the exact line. |
| Cancel a switch with edits | Focus could disappear while the file list was inactive | Cancel retains the buffer and restores the requested row. Undo returns to a clean state. |
| Work in a narrow window | Window buttons could overlap the first action | A separate drag strip protects the controls below 940 px. Project files gives way to the folder picker. |

The project panel is optional and scoped to the current session. A fresh project starts with the editor unobstructed. It trades a persistent multi-level tree for a single directory, parent navigation and a local filter. Quick Open remains available for project-wide lookup.

The production frontend walkthrough covered launch, Commands, Reading, sample preview, Context, Flow, Find, editing a copy, opening a file, the command palette and Outline in both Chromium and WebKit. The viewport matrix was 320 × 540 and 1140 × 750 in light mode, 375 × 600 and 1280 × 760 in dark mode. Browser checks used a simulated desktop bridge. See the [sample flow](desktop-preview.png) and the regression cases in [window chrome](../apps/desktop/tests/window-chrome.test.mjs) and [project files](../apps/desktop/tests/project-files.test.mjs).

On macOS the native walkthrough used the reader fixture. It covered the folder picker, switching files, Command-B, Cancel with a dirty buffer, Escape to source, Undo, the empty Notes panel and an explicit read-only comparison reporting that the editor matched HEAD. The expanded diagram also returned to the selected source line. The settings review exposed a closed Reading dialog interfering with the native accessibility tree. Unmounting that dialog restored the Appearance heading, theme selectors and focus on the active color mode. The [transition test](../apps/desktop/tests/appearance-studio-focus.test.mjs) verifies dismissal order and reopening.

This comparison evaluates navigation steps, focus, hierarchy and available reading space. The local Cursor installation identified itself as Grok Build. These checks do not establish a general preference over a separate Cursor release. OpenCode Go answer and approval visuals used synthetic responses in this pass.

## Window frame review

The [window composition guide](DESIGN-SYSTEM.md#window-composition) records the design decisions. In the 1100 × 760 Mac review, the folder name and filename shared the title strip. The left rail kept Project, Outline and Notes available without another full-width toolbar. After a live refresh the open file and selected folder survived. The updated root heading removed a repeated folder name and an unavailable back arrow. Previewing Light and canceling returned to the original theme. Choosing a symbol, opening Context and switching to Flow showed both branches with the original file saved.

The native sharing indicator occupied the traffic-light region during inspection. The configuration sets the native position and browser geometry checks reserve the clearance. The indicator prevented a direct visual measurement of all three colored buttons.

The resize pass caught two regressions. The panel limit originally included the 4 px channel, which let Context grow wider than source. The limit now uses the space left after the channel. A single compact title row also crowded long filenames, the unsaved marker and nested breadcrumbs at the smallest widths. Below 460 px the native controls retain a separate strip. Project layouts were checked at 320, 375, 459, 460, 599, 600, 939, 940 and 1100 px.

## Whole-window walkthrough

Review status is open. The comparison uses PyCharm’s compact title row, quiet separators and stable editor surface as references. At 720 points the previous Mac layout spent a second 38-point row on window chrome. The file toolbar now shares that space with the window controls. Opaque popovers preserve text contrast above the editor.

| Surface | Observed problem and retest path | Evidence scope |
| --- | --- | --- |
| Welcome, files, commands | Open the sample or a folder. Check the path, read-only mark, long filename and an empty picker. | Mac sample and folder chooser, window-chrome and navigation-feedback tests |
| Line numbers | Open JSON and return to TypeScript. Compare the gutter with the first, sixth and fifteenth lines. CodeMirror initially estimated shorter rows when animation frames were suspended. Measure the mounted editor before displaying the gutter. | Native file switch, suspended-frame regression in editor-gutter and isolated WebKit checks for reference, block and comparison views |
| Editor and reference | Open Find in a short split. Keep the first line visible and close Find without losing the selection. | Browser reference-split tests |
| Outline, Context, Flow | Select a block, switch to Flow and expand it. Confirm the selection paint changes immediately and the exit fits. | Native selection retest and browser geometry checks |
| Callers | Expand a caller, follow Show source and use Back. Keep the caller expanded and focused even when two sites have the same name. Escape collapses the excerpt. | Native reader fixture and repeated-site keyboard regression in caller-map |
| Reading level and Find | Switch from Preview to Source. Check the first painted selection. Hover the Find and Replace fields at 320 pixels, focus them and leave. | Native level switching, Find and previous/next. Browser field feedback in both themes. |
| Settings and Appearance | Jump between sections with motion enabled. The selected row must paint on the first frame. Filter settings, tab through results and fail a save. Keep focus clear of the footer. | Native Connections highlight retest, browser navigation and failure cases |
| Appearance from expanded Flow | Preview Light while code is folded. Check the mode, actions and folded lines together. Resize from narrow to wide and back. The preview must reach the sheet. Escape restores Flow. | Native 720-point retest and browser resize sequence at 720, 1280, 720 and 320 |
| Context divider | Focus the horizontal divider and press Up. The editor shrinks by 24 points. Enter restores the original split. | Native 476 to 452 and back to 476 |
| Profiles | Open Profiles and check that the Mac accessibility tree exposes the name field, Save, Import and Back. Escape and Back return to the filtered Settings page. | Native draft validation and dismissal, browser import and save cases |
| History, Git and recovery | Check the file against HEAD. Escape should return to History. Try a short comparison with multiple changed lines. | Mac clean comparison and focus retest, simulated revisions |
| Notes | Open a blank note and leave it untouched. Type several lines, then simulate a slow save and a failure. Keep the last line and actions visible. | Native initial finding, browser layout and draft checks |
| Project, pins and search | Resize a long list with a selection. Trigger a stale pin update. Check that recovery instructions appear once. | Isolated workspace fixtures |
| OpenCode Go and manual review | Resize the excerpt and test failed connection feedback. Keep the suggested action in view. | Synthetic provider responses only |

Run the desktop tests from `apps/desktop` with `npm test`. Use the reader fixture in `tests/fixtures/reader` for native checks. Inspect both palettes, hover, keyboard focus, scroll limits, disabled controls and dismissal after resizing. Record failures against their exact state. The presence of a control in a screenshot or a passing workflow test alone cannot establish visual sign-off.

Still open are simultaneous native window placement, the full Mac interaction matrix, and confirmation of live service states. Keep local screenshots and machine-specific paths outside the repository.
