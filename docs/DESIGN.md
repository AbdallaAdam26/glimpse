# Reading and interaction

> **Earlier design.** This describes plans or features from before the [simpler desktop app](../apps/desktop/README.md). It is kept for reference.

[Specification](PRODUCT.md) · The code is the main character. Use spacing, alignment, contrast and type weight before adding containers or labels.

## First frame

Open a directory to a compact, dismissible overview. Its reading path links directly to symbols. On a file, show the path, line numbers and code. Reveal tabs only for multiple buffers. Keep the status line borderless. Hide explorer, minimap, Git indicators, help, AI sidebar and settings by default. Brand marks belong on startup or in the app menu. Use a small activity mark only while there is work.

Start a supported file at level 3. With no configured AI, show signatures, documentation and structural previews immediately. A loading placeholder reserves the summary line only when a request is actually scheduled. Never animate a permanent idle indicator.

## One source, multiple representations

| Key | Representation | Visible information |
| --- | --- | --- |
| 1 | Outline | Short responsibility title or symbol name with source range |
| 2 | Summary | Actual signature, folded body and one quiet sentence |
| 3 | Preview | Summary plus representative source lines and omitted range |
| 4 | Source | Full annotated source, with manual folds available |

At level 2 allow signatures alone. At level 3 prefer the signature, guard, decisive operation and return when they fit. A **trial** limit of three body lines is adjustable. Preserve original order and line numbers. Mark each omission explicitly. Copying code omits generated text. Offer separate actions for copying visible excerpts and exact source, with the range clear.

Parse declarations and nested branches, loops and handlers locally. Optional AI sections group contiguous source within a parent. Disallow crossed or duplicated ranges. Prefer the parser on disagreement and fall back to plain text on unsupported files. A preview never changes the underlying source or clips model context to visible lines.

**Block treatments** include document, bordered, indentation guides and minimal separators. Use minimal by default in the next study. Let the selected block gain one quiet alignment cue. Avoid repeated titles, pills, line totals and permanent pros/cons under each function.

## Controls to test

| Intent | Keyboard proposal | Behavior |
| --- | --- | --- |
| Move by block | j/k or arrows in navigation mode | Select without invoking a model on every key |
| Change representation | 1–4 in navigation mode | Keep current symbol and return point |
| Unfold or fold | Space in navigation mode | Act on nearest logical region, retain children |
| Explore | Peek, split, definition, map or highlight from palette | Record jumps, allow back and forward |
| Find | Cmd/Ctrl+P for files, Cmd/Ctrl+F in source | Rank exact symbol definitions above matches in callers |
| Commands | Cmd/Ctrl+K | Search actions, explanations, profiles, settings and shortcuts |
| Dismiss | Escape | Close the most recent transient layer and restore focus |

Single printable keys belong to text entry in an editable buffer. Provide equivalent actions in menus, palette and remappable bindings. Preserve native terminal key conflicts through alternate bindings.

## Spatial stability and density

Anchor by document, revision, symbol path, source offset and viewport row. Keep the selected line at that row when possible. If hidden by compression, anchor its owning signature and retain the source offset for expansion. Resizing reflows margins before it shrinks code. A wide display can show an inspector. A narrow display opens a temporary pane with a clear return action.

Keep focus dimming subtle and adjustable. Automatic folding and isolation are opt-in. Focus never changes source. Display one-line summaries during skimming and on request during reading. Offer inline, unbordered margin and expanded block placement. Reserve inline warnings for material concerns. Make severity legible without color. Background completion must not move source, steal input or unfold anything.

Profiles include Read, Skim, Understand, Review, Learn, Focus, Edit and custom presets. Changing profile preserves unsaved buffers, current selection and navigation history. Opening a large diagram is a deliberate action. Reduced motion makes zoom and focus immediate.

## Notes and boundaries

Anchor personal comments, bookmarks and questions by path, range, source fingerprint and symbol. Keep generated observations distinct. Reattach only on a confident match after edits. Otherwise show the original excerpt as unresolved and offer manual relocation. Search and export notes to Markdown without editing source.

Test nested and malformed functions, duplicate symbol names, long lines, narrow windows, rapid density changes, delayed analysis, moved notes and returning from a deleted target. A broken link must explain the loss and leave the current view intact.
