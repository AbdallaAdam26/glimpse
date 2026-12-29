# Glimpse design system

**Start at the source.** A reader should be able to name the file, locate the current block and return from an explanation without hunting for their place. Give the strongest contrast to the code and the next consequential action. Use [Silver Folio in Relief](BRAND.md) on launch and identity surfaces. Leave its bevels and shading out of working controls.

[Reading and interaction](DESIGN.md), [personalization](CUSTOMIZATION.md), [approved diagrams](INTELLIGENCE.md#interactive-diagrams--approved-response-design) and [decisions](../DECISIONS.md) govern this guide. The file status treatment below ships in this pass. The remaining rules are Glimpse design targets for cross-feature review. Preserve existing themes, overrides, shortcuts and user choices.

## Evidence and interpretation

Compared actual public images and synthetic desktop Chromium captures side by side on 2026-12-29. The middle column describes visible evidence. The right column records our choices.

| Surface | Observed | Glimpse direction |
| --- | --- | --- |
| [Cursor 2.0](https://cursor.com/changelog/2-0) · [editor](https://ptht05hbb1ssoooe.public.blob.vercel-storage.com/assets/changelog/changelog-2-0-1.png) | A selected explorer icon, open tree, named tab and breadcrumb repeat location at three scales. | Put parent path, filename and optional symbol trail on one line. Show a tree on request and tabs only for multiple buffers. |
| Cursor · [plan](https://ptht05hbb1ssoooe.public.blob.vercel-storage.com/assets/changelog/changelog-2-0-0.png) and [model menu](https://ptht05hbb1ssoooe.public.blob.vercel-storage.com/assets/changelog/changelog-2-0-2.png) | A compact menu sits beside Build. Shortcuts align on the right. A check identifies the selected model. | Group related variants with their action. Show effective choices in place. Keep model controls out of routine reading. |
| [Dia](https://www.diabrowser.com/) · [page](https://cdn.sanity.io/images/e5fj2khm/production/0e06e3b0397bb8e9737cbe96ad6170e9e43844d5-2282x1516.png) and [answer](https://cdn.sanity.io/images/e5fj2khm/production/d685014ed6e8c681a25ea03e064da6f5022f2794-1141x758.png) | A low-contrast location row leaves the page dominant. Compact tool steps precede a heavier answer. The composer has its own shadow. | Quiet the path, weight the filename and separate evidence from conclusions. Reserve elevation for overlays. Keep secondary text readable. |
| Glimpse before | Launch has two opening actions and a sample. Source has two tool rows, a persistent Saved label and a lower explanation line. At 320 px status sits opposite the filename. F8 repeats some source evidence. Reading settings mix typography and behavior. | Remove idle status ink. Preserve source height and keyboard access. Consolidate repeated information at its point of use. |

The reference images establish composition only. Cursor's isolated launch did not yield a usable capture. Dia's temporary profile isolation was unverified, so the installed browser stayed closed. No claims about their current builds, timing, save behavior or accessibility follow from stills. Keep captures and comparison sheets local and outside the repository.

## Working surfaces

| Always visible in normal reading | On demand | Only when relevant |
| --- | --- | --- |
| Filename, available parent path, line numbers by default, current representation, code, Context, Commands, Open and Save or read-only control | Folder, outline, symbol jumps, notes, history, settings, search, diagrams and assistance through named triggers or Commands | Modified mark, pending operation, draft protection, stale source, permission boundary, actionable error |

- **File status.** Reserve 20 px immediately after the basename for one 8 px ink dot. Its presence means the buffer differs from the saved baseline. Hover the name or dot to reveal Unsaved in the 72 px progress space. Keep the status text in an atomic polite live region. A clean editable file says Saved there only. Save stays in place, disabled when unavailable. Keep ⌘/Ctrl+S and keyboard focus feedback.
- **Persistence.** Keep the dot during an outstanding write. Clear it when the buffer matches the baseline, including undo. A later edit survives confirmation of the earlier snapshot. Name pending work in the reserved space. Copy progress belongs to recovery. A copy never marks the original saved. Preserve dirty state under a session lock. Keep sample and temporary copy labels explicit.
- **Failure.** One persistent recovery notice owns the reason and available actions. Keep Compare with Disk, Save a Copy, retry where supported and Dismiss reachable. Acknowledge disk changes separately from local edits. Never replace the buffer or silence discard protection as a side effect of dismissal. No success toast or idle animation.
- **Navigation.** Open supported files at Preview unless preferences override it. Preserve revision, selection, folds, source offset and viewport row across levels 1–4, jumps and resize. Keep the nearest visible signature as the anchor. Back restores the previous location. Prioritize basename and active symbol over ancestors. Expose full names on demand. Keep Commands and Exit in distraction-free mode.
- **Assistance.** Local evidence comes first. Identify generated text, provider, scope, exclusions and cost or permission consequences before dispatch. No request on mere focus. Show progress only for scheduled work. Support cancel, partial results, retry and stale-source warnings. Keep generated prose out of copied source.
- **Diagrams.** Follow the approved flow study, including warm nodes, coral text, rounded connectors and dashed decision outlines with explicit labels. Show all paths, then emphasize the selected branch. Reflow horizontally to vertically with available space. Preserve focus and selection. Enter or Space reveals detail, Escape returns, a separate action opens source. Supply ordered text traversal. No permanent diagram toolbar.

## Common controls

| Element | Rule |
| --- | --- |
| Type | System UI sans, 14/21 body, 13/19.5 tools, 12/18 secondary, 16/22 section titles. Use 400 for prose, 500 for actions and 600 for names and titles. Reserve 32 px for launch. Code defaults to ui-monospace, Menlo, monospace at 14 px with 1.65 leading. Respect reading settings. |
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
| P0 | Recovery | Lead with the failure and basename. Reveal the full path on request so a long path cannot bury the reason. Verify keyboard reach to every safe action with 320 px width and enlarged text. |
| P1 | Editor and navigation | Group file operations separately from reading tools. Move low-frequency tools into a named overflow menu at narrow widths. Keep Context, Commands and save access obvious. Check keyboard focus wins over a stationary pointer after closing settings. |
| P1 | F8 Context | Show one conclusion, nearby line links and expandable evidence. Remove repeated return expressions. Preserve the source row while resizing and return to it on Escape. |
| P1 | Reading and Appearance | Keep search and profile scope first. Group level and preview, typography, editor behavior, then advanced options. Show effective value, origin and reset. Preview on real code with undo and cancel. |
| P2 | Launch, folders and sample | Keep Open file and Open folder first, sample secondary. Give an empty folder or zero matches a concrete next action. Preserve a clear return from temporary editing. |
| P2 | Assistance and diagrams | Review disclosure, keyboard traversal, stale links and cancel with synthetic local results. Verify text parity and focus after narrow reflow. |

For each change compare dark and light at 320, 768 and desktop widths. Test keyboard-only entry and return, long names, modified and locked buffers, delayed work, failure, undo and reduced motion. This pass used synthetic Playwright with a mocked native bridge. Native Tauri rendering, VoiceOver speech, enlarged text, custom theme contrast and live provider behavior remain unverified.
