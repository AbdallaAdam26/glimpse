# Glimpse design system

> **Earlier design.** This describes plans or features from before the [simpler desktop app](../apps/desktop/README.md). It is kept for reference.

**Start at the source.** A reader should be able to name the file, locate the current block and return from an explanation without hunting for their place. Give the strongest contrast to the code and the next consequential action. Use [Silver Folio in Relief](BRAND.md) on launch and identity surfaces. Leave its bevels and shading out of working controls.

[Reading and interaction](DESIGN.md), [personalization](CUSTOMIZATION.md), [approved diagrams](INTELLIGENCE.md#interactive-diagrams--approved-response-design) and [decisions](../DECISIONS.md) govern this guide. The file status and recovery treatments below are implemented. Use the other rules as targets for cross-feature review. Preserve existing themes, overrides, shortcuts and user choices.

## Window composition

This section governs current geometry and supersedes the earlier phase 3 dimensions. The primary reference is the installed macOS PyCharm workspace and its recorded welcome tab. The secondary reference is the restrained tool density in Grok Build. The goal is to keep the source line and current file identifiable throughout each change of view.

### Reading the references

The live PyCharm window put the traffic lights, project menu and global actions on one horizontal axis. At the recorded scale the title strip occupied about 32 logical points, the tool rails about 30 each, and the bottom strip about 24. The darkest areas were the flat interiors of the tree and editor. The slightly lighter material around them joined the title, rails and footer. Rounded corners belonged to panes. Most rows had square, unfilled resting states. The selected file tab picked up a small amount of light. A single horizontal highlight tracked the current line into the gutter.

The welcome recording used the same outer frame around a much quieter view. The light was concentrated above the action group and faded before the bottom edge. The project tree, toolbar and background stayed in place when menus opened. Grok Build gave fewer actions permanent space and grouped the entry points around a single identity. Glimpse uses that lower density inside the PyCharm-style frame. A cool wash belongs to Silver Folio. Project colors and reference artwork stay out of the source area.

### Material, geometry and motion

| Layer | Treatment | Behavior |
| --- | --- | --- |
| Mac title | 38 pt band, native lights 12 pt from the left and centered at y = 19 pt, 88 pt reserved before desktop controls | At 600 px and above, share the title band with the file controls. Drag empty space. Keep controls clickable and leave room for the macOS sharing indicator. Other systems keep their standard title bars. The current Tauri macOS backend adds the configured vertical value to the button height. A value of 21 produced a 12 pt top margin on the review Mac. Recheck the rendered position when updating the backend. |
| Outer frame | 93% panel and 7% foreground, with the theme accent fading from near the project. On supported Macs use 76% opacity over native sidebar material. | Only the outer frame picks up the desktop. Increased contrast or reduced transparency gives it a solid base. |
| Pane | 8 px radius, 4 px channel and 5 px outer inset. The secondary surface mixes 65% background with 35% panel. | Keep the editor opaque. At 600–760 px use a 3 px channel and 4 px outer inset. Below 600 px use a 2 px channel, square edges and no outer inset. |
| Navigation | 40 px left rail at 940 × 400 and above. Use 30 px targets on 34 px centers. File rows are at least 26 px high. | Show the active tool with a tint. Place its hint next to the rail. Return the controls to the header in smaller windows. |
| Type | System UI for controls, 13 px file and folder labels, smaller shortcuts and metadata. Keep the user's editor font independent. | Emphasize selection through weight and fill. Reserve saturated syntax colors for source and semantic details. |
| Movement | Use 100–110 ms hover feedback on ordinary buttons. Paint toggles and selections immediately. Keep pane resizing synchronous with the pointer. | Never slide the source under a selection. Respect reduced motion. Return focus to the invoking control or source on dismissal. |

### Screen-by-screen rules

| View | Layout and transition |
| --- | --- |
| Welcome | Inside the frame, group four existing actions in two 188 px columns at 761 × 510 and above. Center the mark over a 24 px wordmark. Smaller windows get a scrollable list in the same keyboard order. Reading stays in the upper right. |
| Folder and file | A wide folder workspace puts the project name beside the native controls, then the active filename. The project heading replaces a duplicate root name and an unavailable back button. Nested directories regain parent navigation. A standalone file keeps its parent hint. |
| Reader and sample | Put reading levels inside the source header. Highlight one level. Keep Find, folds and undo local to source. The sample retains its temporary-edit and exit controls. The lower edge is available for a single block explanation. |
| Outline, Notes and Project | Use one rail with a stable left edge. Give the active panel its own scrolling surface. The project list yields space when another view opens. Hide the rail in distraction-free reading and Appearance. |
| Context and diagrams | Respect the chosen side. Subtract the channel before computing the half-width limit. Stack below source on small screens. Expanded diagrams fill the workspace and return to their previous size. |
| Search and commands | Keep the command list opaque so underlying text cannot show through it. Scope keyboard selection to the list. Keep in-file search attached to the editor and preserve the caret on return. |
| Settings, profiles and themes | Reading uses section navigation and a fixed action footer. Appearance previews the real source beside the palette. Close the previous dialog before moving focus into the next one. Cancel restores the current palette. |
| Comparison and recovery | Keep the active path visible. History and Git share the local review panel. Put changes against an opaque background. Keep recovery actions outside the scrolling diff. |
| AI review | Keep the provider, selected source and permission decision together. Expand evidence and claims on demand. The editor and line references remain available while reviewing the answer. |

### Review workflow

Use one native window from `npm run tauri:dev` in `apps/desktop`. Vite refreshes interface edits in place. Native configuration changes require restarting that same preview. Run synthetic viewport comparisons headlessly. Package a standalone build for delivery without opening it alongside the live review.

## Evidence and interpretation

### Live Mac walkthrough · 2026-12-29

Orca window captures establish what was visible. Accessibility observations describe controls and state changes reported by macOS. A control in the tree can be obscured or unavailable to a sighted user.

| Surface | Visible in the window | Interaction and accessibility evidence |
| --- | --- | --- |
| Dia 1.63.0 · fresh blank tab | At 746 × 760 the dark window had one roughly 46 px top row. Sidebar, Back, Forward and Reload sat to the left of the plain address. A single blue Add button occupied the far right. The blank canvas began immediately below. No permanent tab strip was visible in this window. | Back and Forward were disabled. Reload left the blank address intact. Toggling the sidebar exposed the selected tab and New Tab, then hid them again. The blank tab advertised Pin, Open as Split, Duplicate, Rename and two Copy Link formats as secondary actions. |
| Cursor.app 3.35.4 · isolated standalone `session.ts` | Three thin rows separated global navigation, the active tab and the symbol path. The filename appeared in the centered title, the tab and the breadcrumb. Split and an ellipsis sat at the far end of the tab row. A muted gutter and a shallow line highlight anchored the code. A dense footer showed position, indentation, encoding, language and activity. Two later setup prompts stacked over the lower left of the editor. | Orca identified the app as Grok Build. The tree confirmed the selected tab, Split Editor Right with an alternate direction, More Actions and a breadcrumb ending in requireAuth. The Settings button reported a click but the image and selected tab did not change. |
| Cursor.app · isolated sample workspace | The workspace showed optional plugin setup. The code was obscured. | The tree reported `session.ts` selected in the sample workspace. Only the standalone window visibly confirmed the editor. Both synthetic files contained identical bytes. |
| Earlier isolated Cursor launch · accessibility only | A sign-in screen covered that workspace. | Command-comma selected a Settings tab with search, categories and a VS Code Settings entry. Control+Tab returned selection to prices.ts. These changes were visible only in the tree. |

**Same-file comparison.** At 1280 × 800 with the same synthetic session.ts, the native editor showed about 18 px between lines. Glimpse Source at 14 px used 23 px. The first code rows started near y=102 and y=94 respectively. Only the native capture includes window controls. Use these measurements only to judge density. Keep Glimpse’s more open leading by default. Give the user a compact option through line spacing. Keep one location row for a single file and reserve the second row for representation and editing. Keep the footer available for the current block and F8. Offer optional setup from launch or Settings so prompts never cover code.

**Signed-in follow-up · accessibility only.** In the authorized 720 px Grok Build window, Command-N opened an empty Untitled-1 editor. Command-W closed it and restored Open project in the same window. Orca confirmed the transition without a screenshot. For Glimpse, keep return paths predictable and restore focus to the action that opened a temporary surface.

**Welcome and editor layout.** Three outlined actions shared the welcome row. The upper toolbar kept the sidebar toggle at the left. Split and overflow occupied the far right of the tab strip. At 1× scale, the empty editor had an approximately 34 px tab row, a 66 px gutter and an 18 px active line. The caret and line number gave the blank surface a clear starting point. Command-B revealed the primary sidebar. The toolbar toggle hid it again.

**Find and return.** Command-F opened a compact overlay near the upper right with previous, next, options and close controls. Escape restored the original editor pixels in that area. Orca identified the editor as focused even though disabled Find controls remained in the accessibility tree. The welcome action row matched its original appearance after closing the untitled tab.

**Glimpse application.** Keep navigation toggles in a predictable position and preserve the first line of code when secondary controls appear. Give temporary surfaces a visible close action or a trigger that toggles them. Test Escape one layer at a time. Check both the visible result and the focused element.

**Limits.** Both apps returned ScreenCaptureKit images. Some background shortcut and click attempts failed on other Spaces or when the IDE lost key-window status. Foreground input reached the authorized IDE. The open menus, settings layouts and multi-tab visuals remain unverified. Sidebar contents were outside the review. The signed-in session already existed. No sign-in, terms acceptance or preference changes were made.

### Published product images

These official images document the depicted versions only. The right column records original Glimpse choices.

| Surface | Observed | Glimpse direction |
| --- | --- | --- |
| [Cursor 2.0](https://cursor.com/changelog/2-0) · [editor](https://ptht05hbb1ssoooe.public.blob.vercel-storage.com/assets/changelog/changelog-2-0-1.png) | A selected explorer icon, open tree, named tab and breadcrumb repeat location at three scales. | Put parent path, filename and optional symbol trail on one line. Show a tree on request and tabs only for multiple buffers. |
| Cursor · [plan](https://ptht05hbb1ssoooe.public.blob.vercel-storage.com/assets/changelog/changelog-2-0-0.png) and [model menu](https://ptht05hbb1ssoooe.public.blob.vercel-storage.com/assets/changelog/changelog-2-0-2.png) | A compact menu sits beside Build. Shortcuts align on the right. A check identifies the selected model. | Group related variants with their action. Show effective choices in place. Keep model controls out of routine reading. |
| [Dia](https://www.diabrowser.com/) · [page](https://cdn.sanity.io/images/e5fj2khm/production/0e06e3b0397bb8e9737cbe96ad6170e9e43844d5-2282x1516.png) and [answer](https://cdn.sanity.io/images/e5fj2khm/production/d685014ed6e8c681a25ea03e064da6f5022f2794-1141x758.png) | A low-contrast location row leaves the page dominant. Compact tool steps precede a heavier answer. The composer has its own shadow. | Quiet the path, weight the filename and separate evidence from conclusions. Reserve elevation for overlays. Keep secondary text readable. |

### Glimpse baseline · synthetic Playwright

Launch offered two opening actions and a sample. Source had two tool rows, a persistent Saved label and a lower explanation line. At 320 px status sat opposite the filename. F8 repeated some source evidence. The file status pass removed the idle label and anchored changes beside the filename. Keep captures and comparison sheets local and outside the repository.

### Silver Folio · phase 3 acceptance

| Surface | Before | Required result |
| --- | --- | --- |
| Launch | Two equally filled opening buttons, a bright sample link and a separate centered mark | Pair the approved 64 px folio with a 36 px wordmark. Align four 42 px rows on one icon axis. Only Open file uses inverse ink. Keep folder, Commands, optional lock and sample reachable in short windows by scrolling. Keep Reading separate. |
| File identity | The entire directory preceded the filename | Start with the basename. Follow the change marker with the immediate parent above 420 px, or the symbol trail when active. Click, Enter or Space reveals selectable text with breaks at directory boundaries. Preserve punctuation, Windows separators and long segments. Escape returns to the name. Outside focus dismisses without moving the editor. |
| Actions | Adjacent icons, persistent desktop shortcut labels and equal spacing across the compact row | Separate source tools, history and folder, reading and commands, then Open and Save. Add hairlines from 461 px. Reveal shortcuts on hover or keyboard focus. Keep Save fixed and tint it only when enabled. Keep More through 336 px and direct History and Folder above it. |
| Dimensions | The command list cut through its last visible shortcut at 320 × 540 | Fit six complete initial command rows at this size. Keep the file bar within 80 px through 720 px and 52 px above it. Keep Read-only beside Open. At 320 px the ordinary header stays 67 px tall. No horizontal page overflow or displaced code when opening a path or More. |

Chromium and WebKit comparisons used synthetic production builds in both themes at 320 × 540 and 1280 × 800, with intermediate resizes. The 421 px locked case exposed a third toolbar row during iteration. Moving the divider breakpoint restored two rows. A custom palette sweep covered 23 widths per engine with normal motion. The paired captures used reduced motion. Local evidence uses `before-` and `after-` for matched frames and `boundary-` and `verified-` for the locked comparison. Recheck with `tests/phase3-design.test.mjs`, `file-bar.test.mjs`, `file-toolbar-overflow.test.mjs` and `file-status-design.test.mjs` under `apps/desktop`.

## Working surfaces

| Always visible in normal reading | On demand | Only when relevant |
| --- | --- | --- |
| Filename, immediate parent when space permits, line numbers by default, current representation, code, Context, Commands, Open and Save or read-only control | Full path, folder, outline, symbol jumps, notes, history, settings, search, diagrams and assistance through named triggers or Commands | Modified mark, pending operation, draft protection, stale source, permission boundary, actionable error |

- **File status.** Reserve 20 px immediately after the basename for one 8 px ink dot. Its presence means the buffer differs from the saved baseline. Hover the name or dot to reveal Unsaved in the 72 px progress space. Keep the status text in an atomic polite live region. A clean editable file says Saved there only. Save stays in place, disabled when unavailable. If disabling a focused Save drops focus, return it to the editor without scrolling. Respect any intervening focus change or open dialog. Keep ⌘/Ctrl+S and keyboard focus feedback.
- **Persistence.** Keep the dot during an outstanding write. Clear it when the buffer matches the baseline, including undo. A later edit survives confirmation of the earlier snapshot. Name pending work in the reserved space. Copy progress belongs to recovery. A copy never marks the original saved. Preserve dirty state under a session lock. Keep sample and temporary copy labels explicit.
- **Failure.** One persistent recovery notice leads with the failure reason and keeps actions in reach. Show the basename as a disclosure for the full, selectable path. Escape collapses it and returns focus. Treat path and reason as separate fields, including when either contains punctuation. Keep Compare with Disk, Save a Copy, retry where supported and Dismiss reachable. Acknowledge disk changes separately from local edits. Never replace the buffer or silence discard protection as a side effect of dismissal. No success toast or idle animation.
- **Navigation.** Open supported files at Preview unless preferences override it. Preserve revision, selection, folds, source offset and viewport row across levels 1–4, jumps and resize. Keep the nearest visible signature as the anchor. Back restores the previous location. Prioritize basename and active symbol over ancestors. Expose full names on demand. Keep Commands and Exit in distraction-free mode.
- **Assistance.** Local evidence comes first. Identify generated text, provider, scope, exclusions and cost or permission consequences before dispatch. No request on mere focus. Show progress only for scheduled work. Support cancel, partial results, retry and stale-source warnings. Keep generated prose out of copied source.
- **Diagrams.** Follow the approved flow study, including warm nodes, coral text, rounded connectors and dashed decision outlines with explicit labels. Show all paths, then emphasize the selected branch. Reflow horizontally to vertically with available space. Preserve focus and selection. Enter or Space reveals detail, Escape returns, a separate action opens source. Supply ordered text traversal. No permanent diagram toolbar.

## Common controls

| Element | Rule |
| --- | --- |
| Type | System UI sans, 14/21 body, 13/19.5 tools, 12/18 secondary, 16/22 section titles. Use 400 for prose, 500 for actions and 600 for names and titles. Reserve 36 px for launch. Code defaults to ui-monospace, Menlo, monospace at 14 px with 1.5 leading and 6 px of padding above and below the code. Compact uses 1.4 and Relaxed uses 1.9. Keep the active line marker in the gutter. Show the top focus mark for split panes or when the active number is absent. |
| Color | Use theme roles bg, panel, ink, dim, line, accent, warning and danger. Default to graphite and silver or paper and charcoal. Keep syntax independent. Aim for at least 4.5:1 text and 3:1 essential marks and focus against adjacent surfaces. Pair color with shape or words. Check both palettes and warn on low-contrast overrides. |
| Icons and targets | Extend the existing FileIcon outline family. Use a 20-unit grid, 18 px drawing, 1.5-unit round strokes and currentColor. Label the control and hide decorative SVG. Aim for 32–34 px targets, 24 px minimum. Keep uncommon actions named. |
| Rhythm and depth | Use 2–4 px inside tool groups, 8–12 between groups, 16–24 around sections. Use 5–6 px control corners and 12 px dialogs. Flat code canvas, one hairline between regions, a fine edge and short soft shadow for floating surfaces. |
| Input | Use quiet buttons for routine actions and one emphasized commit per decision. Hover adds a neutral fill, press deepens it, selection persists with an accessible state. Keep a 2 px focus ring clear of clipping. Disabled controls retain their footprint. Never move a target under the pointer. |
| Menus and hints | Anchor to the trigger, clamp to the viewport, align shortcuts and check current choices. Use arrows and Enter in menus. Expose concise hints on hover and keyboard focus. Escape removes the top layer and restores focus. Keep essential information available without hover. |
| Keys | Show platform modifiers. Offer ⌘/Ctrl+O, P, K and F for open, quick open, commands and find. F6 reaches editor tools, F8 Context and F9 Notes. Keep printable input in editable text. Offer menu or palette equivalents. |
| Panels and overflow | Use a resizable side inspector on wide windows and a temporary bottom pane at narrow widths. Keep Close reachable. Scroll long content inside its region with native scrollbars and stable gutters where needed. Allow code to scroll or wrap by preference. Wrap error details and action groups. Avoid page-wide horizontal scroll. |
| Motion | Acknowledge input immediately. Use 100–150 ms ease-out opacity or small translations for transient layers. No animated layout, pulsing idle controls or moving source. Reduced motion makes transitions immediate. |

## Screen backlog in priority order

| Priority | Screen | Next review and acceptance check |
| --- | --- | --- |
| P1 | File toolbar | Validate discovery of the filename disclosure and More with keyboard and screen reader users. Keep Open, Save, Context and Commands direct. Check localized labels and enlarged type at the two-row boundary. |
| P1 | Find in file | At 320 px in both themes, Find exposed Replace immediately and moved line one down about 101 px. Trial a single search row with Replace and advanced options on demand. Preserve keyboard access, match visibility and focus return. Escape from More must leave Find open. Escape from Find should restore editor focus. |
| P1 | Navigation and menus | Group split and comparison beside the active file. Keep symbol jumps in the trail. Keep a named keyboard route in Commands. Show selected state and shortcut together. Verify Escape returns to the trigger and no hidden control remains in the tab order. Test a long basename and nested trail at 320 and 768 px. |
| P1 | Reading and Appearance | Keep search, Profiles and the existing Typography and Display groups. Test search-to-setting in one keyboard flow. Show the effective scope and reset beside overrides. Return from Appearance to the same setting and retain the editor selection. |
| P1 | F8 Context | Show one conclusion, nearby line links and expandable evidence. Remove repeated return expressions. Preserve the source row while resizing and return to it on Escape. |
| P2 | Launch, folders and sample | Keep Open file and Open folder first, sample secondary. Give an empty folder or zero matches a concrete next action. Preserve a clear return from temporary editing. |
| P2 | Assistance and diagrams | Review disclosure, keyboard traversal, stale links and cancel with synthetic local results. Verify text parity and focus after narrow reflow. |

For each change compare dark and light at 320, 768 and desktop widths. Test keyboard-only entry and return, long names, modified and locked buffers, delayed work, failure, undo and reduced motion. Glimpse checks used synthetic Playwright with a mocked native bridge. The recovery notice was also checked at 18 px. Native Tauri rendering, VoiceOver speech, full-interface text scaling, custom theme contrast and live provider behavior remain unverified.
