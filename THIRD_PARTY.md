# Sources and acknowledgments

The [MIT license](LICENSE) covers original Glimpse work. Dependencies and bundled libraries retain their own licenses.

## Editor study

The [offline editor](prototypes/editor/editor.js) uses [CodeMirror 6](https://codemirror.net/) and [Lezer](https://lezer.codemirror.net/) for the editing surface, syntax and folding. [esbuild](https://esbuild.github.io/) produces the browser bundle. The [package versions](prototypes/editor/package-lock.json) and [copyright and license notices](prototypes/editor/NOTICES.txt) accompany that bundle. [Playwright](https://playwright.dev/) drives the browser checks.

## Desktop sidebar

The sidebar uses [Lucide React 1.97.0](https://www.npmjs.com/package/lucide-react/v/1.97.0) for its tool icons. The [Lucide and Feather license notices](apps/desktop/public/lucide-LICENSE.txt) ship with the desktop assets.

## Design references

[tuicr](https://github.com/agavra/tuicr) inspired the original reading workflow. The diagram studies explore the presentation of interactive chat responses. The [decision record](DECISIONS.md) distinguishes evaluated tools from adopted dependencies.

## Contributions

For any imported or adapted source, record the upstream URL, revision, destination, scope of changes and applicable license here. Preserve required notices with the material. List dependencies in the relevant manifest and lockfile.

## Desktop reader

The [desktop editor](apps/desktop/src/editor/) builds on the Glimpse editor study. It uses CodeMirror and Lezer for editing, syntax trees and highlighting. [React and React DOM](https://github.com/facebook/react) render the desktop shell. The [Tauri JavaScript API and CLI](https://github.com/tauri-apps/tauri) bridge the shell to the host. [Vite](https://vite.dev/), [its React plugin](https://github.com/vitejs/vite-plugin-react), [TypeScript](https://github.com/microsoft/TypeScript), [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped) and Playwright support development and verification. See the [manifest](apps/desktop/package.json) and [resolved dependency tree](apps/desktop/package-lock.json) for exact versions, integrity hashes and license identifiers.

## Native file operations

[Tauri](https://github.com/tauri-apps/tauri) hosts the app. [rfd](https://github.com/PolyMeilex/rfd) provides the native picker and [Serde](https://serde.rs/) serializes documents. [same-file](https://github.com/BurntSushi/same-file) checks file identity, [tempfile](https://github.com/Stebalien/tempfile) stages writes and [libc](https://github.com/rust-lang/libc) exposes Unix open flags. See the [Rust manifest](apps/desktop/src-tauri/Cargo.toml) and [lockfile](apps/desktop/src-tauri/Cargo.lock).

The desktop outline uses the existing CodeMirror JavaScript syntax tree. The [editor checks](apps/desktop/src/editor/Editor.test.mjs) now bundle their fixtures with a direct [esbuild](https://github.com/evanw/esbuild) development dependency. Session history uses the Rust standard library.

[serde_json](https://github.com/serde-rs/json) encodes and validates the two local reader preferences. Reading levels reuse the CodeMirror and Lezer syntax trees and folding APIs listed above.

The [block context extractor](apps/desktop/src/editor/blockContext.ts) reads the installed CodeMirror and Lezer syntax trees. It uses local source evidence and does not depend on an external analysis service.

Workspace navigation uses [regex](https://github.com/rust-lang/regex) for local ignore patterns, [rustix](https://github.com/bytecodealliance/rustix) for Unix directory operations and [winapi-util](https://github.com/BurntSushi/winapi-util) for Windows link counts. The picker, file identity checks and tests reuse rfd, same-file and tempfile. See the [workspace implementation notes](apps/desktop/src-tauri/README.md#scope-and-filtering).

The [folder browser](apps/desktop/src/folders/FolderBrowser.tsx) uses the Tauri commands above and React. The workspace picker and concurrent directory reads use Rust standard library synchronization.

The [relationship diagram](apps/desktop/src/editor/diagram/BlockDiagram.tsx) adapts the original [Glimpse diagram study](prototypes/diagrams/index.html) to React and local syntax facts. No external rendering service or diagram dependency is used.

[Local behavior and trade-off descriptions](apps/desktop/src/editor/insights.ts) and [caller lookup](apps/desktop/src/editor/callers.ts) use the existing CodeMirror and Lezer parse tree. The rules and descriptions are original to Glimpse.

[Import previews](apps/desktop/src/context/peek.ts) reuse the CodeMirror JavaScript and TypeScript parsers and the [native workspace implementation](apps/desktop/src-tauri/src/workspace/imports.rs). Glimpse performs a bounded search for direct exports without loading or running the target module.

Midnight and Porcelain are original [Glimpse palettes](apps/desktop/src/appearance/palette.ts). Syntax styling uses Lezer highlight tags and CodeMirror. Appearance storage uses the existing Serde, serde_json and tempfile dependencies.

The [notes store](apps/desktop/src-tauri/src/notes/store.rs) uses [RustCrypto sha2 0.11.3](https://crates.io/crates/sha2/0.11.3) and [hex 0.4.3](https://crates.io/crates/hex/0.4.3) for path identifiers and revisions. Both are available under MIT or Apache-2.0. These identifiers do not encrypt note text. The editor uses the existing CodeMirror and Lezer parsers to anchor notes to symbols.

The [command palette](apps/desktop/src/navigation/Navigation.tsx) and [file ranking](apps/desktop/src/navigation/rank.ts) are original Glimpse code. Keyboard actions reuse CodeMirror commands and the on-demand filename scan uses the existing native workspace filters and filesystem dependencies.

The [context preview](apps/desktop/src/context/preview/manifest.ts) uses the existing CodeMirror and Lezer source ranges, browser TextEncoder and Clipboard APIs. No external service or new dependency is involved.

[Markdown notes export](apps/desktop/src-tauri/src/notes/export.rs) uses rfd for destination selection, same-file for document identity and tempfile for writes that refuse to replace existing files. The Markdown formatter is original Glimpse code.

## Terminal reader

The [terminal client](apps/terminal/README.md#dependencies) uses [rustix](https://github.com/bytecodealliance/rustix) for Unix terminal controls, [signal-hook](https://github.com/vorner/signal-hook) for termination handling, [unicode-segmentation](https://github.com/unicode-rs/unicode-segmentation) and [unicode-width](https://github.com/unicode-rs/unicode-width) for grapheme and display boundaries, and [tempfile](https://github.com/Stebalien/tempfile) for isolated tests. The linked dependency table records versions and license choices. The shared TypeScript reading fixture is original to Glimpse.

[Terminal navigation](apps/terminal/src/language.rs) uses [Tree-sitter](https://github.com/tree-sitter/tree-sitter) and its [JavaScript](https://github.com/tree-sitter/tree-sitter-javascript) and [TypeScript](https://github.com/tree-sitter/tree-sitter-typescript) grammars. [serde_json](https://github.com/serde-rs/json) reads fixture expectations in tests. Versions and licenses appear in the [terminal dependency table](apps/terminal/README.md#dependencies).

Desktop symbol search reuses the Glimpse picker and outline. [Location history](apps/desktop/src/editor/locationHistory.ts) uses CodeMirror state and view APIs for selections and scroll snapshots.

## Disk comparison and recovery

[Inline comparison](apps/desktop/src/editor/diskDiff.ts) uses [@codemirror/merge 6.13.0](https://github.com/codemirror/merge/tree/6.13.0) (MIT) for unified change regions and unchanged-line folding. [Native recovery](apps/desktop/src-tauri/src/files/disk.rs) reuses Glimpse’s text checks, same-file for identity checks, rfd for destination selection and tempfile for writes that refuse to overwrite existing files.

[Session history restoration](apps/desktop/src/editor/restoreRevision.ts) uses CodeMirror commands for isolated undo, language APIs for folds and state effects for Glimpse’s line-ending metadata. It adds no dependencies.

The [terminal folder browser](apps/terminal/src/browser/rules.rs) uses [ignore 0.4.35](https://github.com/BurntSushi/ripgrep/tree/master/crates/ignore) (MIT or Unlicense) to evaluate local ignore patterns and rustix for directory-relative filesystem operations.

[Live reader preferences](apps/desktop/src/editor/readerDisplay.ts) use CodeMirror state compartments and view extensions. Glimpse implements the [relative gutter](apps/desktop/src/editor/relativeNumbers.ts) with CodeMirror gutter markers and validates stored display settings with the existing Serde dependencies.

[Find in Files](apps/desktop/src-tauri/src/workspace/search.rs) uses Rust standard library string matching and the existing Glimpse workspace filters, same-file, rustix and shared text reader. [Result navigation](apps/desktop/src/editor/useSearchHit.ts) uses CodeMirror state and view APIs. No new dependencies were added.

[Workspace callers](apps/desktop/src/editor/workspaceCallers.ts) use the existing CodeMirror JavaScript language package and Lezer syntax trees for import bindings and direct calls. [Native path checks](apps/desktop/src-tauri/src/workspace/imports.rs) reuse Glimpse’s relative import resolver, same-file and rustix. No new dependencies were added.

[Read-only exploration](apps/desktop/src/editor/sourceAccess.ts) uses existing CodeMirror state, search and view APIs. Glimpse enforces the session mode in the native file commands using Tauri state and Rust synchronization primitives. No dependencies were added.

[Branch flow](apps/desktop/src/editor/branchFlow.ts) reads CodeMirror and Lezer syntax nodes. The [interactive routes](apps/desktop/src/context/flow/BranchFlow.tsx) use React and SVG, informed by the local diagram study and the supplied authentication flow reference. No external renderer or source code was imported.

[Terminal folds](apps/terminal/src/viewer/folds.rs) use the existing Tree-sitter symbol ranges and Rust standard library collections. No dependencies were added.

[Block summaries](apps/desktop/src/editor/blockSummary.ts) use the existing CodeMirror and Lezer syntax tree and Glimpse’s expression helpers. The reading preference uses Serde. No new dependencies or external model calls were added.

## Python reading

The desktop [language adapter](apps/desktop/src/editor/languages.ts) uses [@codemirror/lang-python 6.2.1](https://github.com/codemirror/lang-python) and [@lezer/python 1.1.22](https://www.npmjs.com/package/@lezer/python/v/1.1.22). The [terminal parser](apps/terminal/src/language.rs) uses [tree-sitter-python 0.25.0](https://github.com/tree-sitter/tree-sitter-python/tree/v0.25.0). All three packages use the MIT license. Glimpse’s reading rules and fixtures are original.

[Python Context](apps/desktop/src/editor/pythonContext.ts) uses the existing CodeMirror and Lezer Python packages to identify declarations, docstrings and expressions. The summary rules and source links are original Glimpse code.

The [terminal callers list](apps/terminal/src/viewer/callers.rs) reuses the existing Tree-sitter JavaScript, TypeScript and Python indexes. No new dependencies were added.

[Python Flow](apps/desktop/src/editor/pythonFlow.ts) reads the existing Lezer Python syntax tree and reuses Glimpse’s React and SVG branch diagram. No dependencies were added.

Root exclusions reuse the [regex](https://github.com/rust-lang/regex) matcher in the desktop workspace and [ignore](https://github.com/BurntSushi/ripgrep/tree/master/crates/ignore) in the terminal, with the existing rustix file checks and shared Glimpse text reader.

[Workspace excerpts](apps/desktop/src/context/preview/WorkspaceExcerpt.tsx) use Glimpse’s file picker, [line range helper](apps/desktop/src/editor/attachmentRange.ts) and browser clipboard APIs. Native reads reuse the shared Glimpse reader, same-file, rustix and winapi-util. No new dependencies were added.

[Focus dimming](apps/desktop/src/editor/focusDimming.ts) uses CodeMirror view plugins, line decorations and Lezer syntax ranges. Preferences reuse the existing Serde implementation. No dependencies were added.

[Python note anchors](apps/desktop/src/editor/noteSymbols.ts) use the existing CodeMirror and Lezer Python parser. [Excerpt copying](apps/desktop/src/context/preview/writeExcerpt.ts) uses the browser ClipboardItem, Blob and AbortSignal APIs. No new dependencies were added.

[Desktop pins](apps/desktop/src/pins/useWorkspacePins.ts) use React and CodeMirror reading positions. [Terminal pins](apps/terminal/src/browser/pins.rs) reuse rustix and ignore for fresh scoped reads. No additional dependencies were introduced.

The [reference pane](apps/desktop/src/editor/ReferenceEditor.tsx) uses React and the existing CodeMirror language, folding, search and view packages. [Scoped sibling reads](apps/desktop/src-tauri/src/workspace/sibling.rs) share Glimpse’s text reader, same-file, rustix and winapi-util with context attachments. No dependencies were added.

[Reference navigation](apps/desktop/src/reference/readReference.ts) uses the existing Glimpse resolver, CodeMirror selections and Lezer export analysis. [Terminal line jumps](apps/terminal/src/viewer/line_prompt.rs) reuse the reader’s input and navigation code. No dependencies were added.

[File creation](apps/desktop/src-tauri/src/files/create.rs) uses the existing rfd picker, tempfile for no-clobber writes and same-file for identity checks. The initial editing state uses React and CodeMirror. No dependencies were added.

[Context copy limits](apps/desktop/src/editor/contextBudget.ts) use the browser TextEncoder API, existing CodeMirror source ranges and Serde preferences. No additional dependencies were introduced.

[Primary caret restoration](apps/desktop/src/editor/useBuffer.ts) uses CodeMirror’s view focus API. Playwright drives the Chromium regression checks. No dependencies were added.

[Local checkpoints](apps/desktop/src-tauri/src/checkpoint.rs) reuse Serde, sha2, hex and tempfile. The rustix process feature supplies Unix ownership checks. [Checkpoint comparisons](apps/desktop/src/editor/DiskComparison.tsx) reuse CodeMirror Merge. No new packages were added.

[External change checks](apps/desktop/src-tauri/src/files/disk/status.rs) reuse Glimpse’s shared reader and [same-file](https://crates.io/crates/same-file) for file identity. [Comparison navigation](apps/desktop/src/editor/changeNavigation.ts) uses the installed [CodeMirror Merge and View APIs](https://codemirror.net/docs/ref/#merge). No additional dependencies or vendored source.

[Terminal syntax colors](apps/terminal/src/language/highlight.rs) use highlight queries distributed by [tree-sitter-javascript](https://github.com/tree-sitter/tree-sitter-javascript), [tree-sitter-typescript](https://github.com/tree-sitter/tree-sitter-typescript) and [tree-sitter-python](https://github.com/tree-sitter/tree-sitter-python) through the existing MIT-licensed crates. The [NO_COLOR convention](https://no-color.org/) controls foreground colors. No query files were vendored.

[Block comparisons](apps/desktop/src/editor/blockChanges.ts) use the existing [Lezer](https://lezer.codemirror.net/) syntax trees and Glimpse’s source evidence. [Comparison navigation](apps/desktop/src/editor/changeNavigation.ts) uses browser selection APIs alongside CodeMirror. No new dependencies or copied source.

[Terminal symbol filtering](apps/terminal/src/viewer/picker.rs) reuses Glimpse’s Tree-sitter index, [unicode-segmentation](https://crates.io/crates/unicode-segmentation) for grapheme editing and [unicode-width](https://crates.io/crates/unicode-width) for terminal layout. No new dependencies or vendored code.

[Token styling](apps/desktop/src/editor/syntaxColors.ts) uses the installed [CodeMirror](https://codemirror.net/docs/ref/) and [Lezer](https://lezer.codemirror.net/docs/ref/) highlighting APIs. [Native style validation](apps/desktop/src-tauri/src/settings/appearance/styles.rs) uses [Serde](https://serde.rs/). No additional dependencies or copied code.

[Reader typography](apps/desktop/src/typography.ts) uses system-installed font families through CSS and the existing [CodeMirror view](https://codemirror.net/docs/ref/#view) for layout. No font assets are bundled or downloaded. Native preferences use the existing Serde dependency.

[Recovery drafts](apps/desktop/src-tauri/src/checkpoint/recovery.rs) reuse Glimpse’s local checkpoint storage with the existing [Serde](https://serde.rs/), [sha2](https://crates.io/crates/sha2) and [tempfile](https://crates.io/crates/tempfile) crates. Comparisons use [CodeMirror Merge](https://codemirror.net/docs/ref/#merge). No new dependencies or copied code.

[Workspace declaration search](apps/desktop/src/editor/workspaceSymbols.ts) reuses Glimpse’s outline, the existing [CodeMirror language packages](https://codemirror.net/docs/ref/#language) and [Lezer](https://lezer.codemirror.net/) trees. [Candidate scanning](apps/desktop/src-tauri/src/workspace/symbols.rs) builds on the shared Rust reader. No new dependencies or vendored code.

[Python sibling links](apps/desktop/src/editor/pythonImports.ts) use the existing [CodeMirror Python](https://github.com/codemirror/lang-python) and [Lezer](https://lezer.codemirror.net/) packages. [Sibling identity checks](apps/desktop/src-tauri/src/workspace/imports/python.rs) use the installed [same-file](https://crates.io/crates/same-file) crate and Glimpse workspace policy. No new dependencies or vendored code.

[Python caller navigation](apps/desktop/src/editor/pythonWorkspaceCallers.ts) builds on the installed [CodeMirror Python](https://github.com/codemirror/lang-python) language, [Lezer](https://lezer.codemirror.net/) trees and existing workspace verification. No new dependencies or copied code.

[Terminal function context](apps/terminal/src/viewer/callers.rs) reuses Glimpse’s [Tree-sitter](https://tree-sitter.github.io/tree-sitter/) index and existing terminal rendering helpers. No additional dependencies or vendored source.

[Folder overviews](apps/desktop/src-tauri/src/workspace/overview.rs) reuse Glimpse’s workspace scanner and shared text reader. [Reading suggestions](apps/desktop/src/editor/readingGuide.ts) are local heuristics based on the product specification. No new dependencies or copied code.

[Terminal filtering](apps/terminal/src/browser/filter.rs) reuses [unicode-segmentation](https://crates.io/crates/unicode-segmentation) and [unicode-width](https://crates.io/crates/unicode-width) for editing and rendering. No new dependencies or copied code.

[Replacement review](apps/desktop/src/editor/replacementReview.ts) previews transactions produced by the installed [CodeMirror search, state and view packages](https://codemirror.net/docs/ref/#search). No additional dependencies or copied code.

[Reading profiles](apps/desktop/src-tauri/src/settings/profiles.rs) use Glimpse’s existing settings validation, [Serde](https://serde.rs/) and [sha2](https://crates.io/crates/sha2) for local revision checks. No additional dependencies or copied code.

[Local revisions](apps/desktop/src-tauri/src/history/local.rs) use Glimpse’s storage helpers, [Serde](https://serde.rs/), [sha2](https://crates.io/crates/sha2) and [Rustix](https://crates.io/crates/rustix). The comparison reuses [CodeMirror Merge](https://codemirror.net/docs/ref/#merge). No new dependencies or vendored code.

[Local Python call links](apps/desktop/src/editor/pythonCalls.ts) use existing [CodeMirror Python](https://github.com/codemirror/lang-python) and [Lezer](https://lezer.codemirror.net/) syntax APIs. No new dependencies or copied code.

[Terminal reload](apps/terminal/src/browser/scope.rs) and immediate terminal restoration use the existing [rustix](https://github.com/bytecodealliance/rustix) dependency and Glimpse reader. The [PTY driver](apps/terminal/tests/pty_driver.py) uses the Python standard library. No new dependency or copied implementation.

[Call path diagrams](apps/desktop/src/editor/callPath.ts) use existing Glimpse bindings, [CodeMirror](https://codemirror.net/) language packages and [Lezer](https://lezer.codemirror.net/) syntax trees. The React tree and keyboard controls use existing project components. No new dependencies or copied implementation.

[Reading profile exchange](apps/desktop/src-tauri/src/settings/profiles/portable.rs) reuses [rfd](https://github.com/PolyMeilex/rfd), [Serde](https://serde.rs/), [same-file](https://github.com/BurntSushi/same-file) and Glimpse storage helpers. No dependencies or external implementations were added.

[Terminal shortcut help](apps/terminal/src/help/keys.rs) uses the existing [unicode-width](https://github.com/unicode-rs/unicode-width) crate and Glimpse terminal display utilities. No new dependencies or copied code.

[Reference highlights](apps/desktop/src/editor/referenceHighlights.ts) use existing [CodeMirror view decorations](https://codemirror.net/docs/ref/#view.Decoration) and Glimpse parser bindings. No new dependencies or copied code.

[Definition preview](apps/desktop/src/editor/definitionPeek.ts) reuses [CodeMirror tooltips](https://codemirror.net/docs/ref/#view.showTooltip), Lezer trees and existing Glimpse bindings. No new dependencies or copied code.

[Workspace pin snapshots](apps/desktop/src-tauri/src/workspace/pins.rs) reuse existing Glimpse workspace and local storage checks, [Serde](https://serde.rs/) and [RustCrypto SHA-2](https://github.com/RustCrypto/hashes/tree/master/sha2). No new dependencies or copied code.

[Function navigation](apps/desktop/src/editor/referenceNavigation.ts) uses existing [CodeMirror keymaps](https://codemirror.net/docs/ref/#view.keymap), reference groups and location history. No additional dependencies or copied code.

[Terminal Quick Open](apps/terminal/src/browser/quick.rs) reuses existing [rustix](https://github.com/bytecodealliance/rustix), [ignore](https://github.com/BurntSushi/ripgrep/tree/master/crates/ignore) and Glimpse folder navigation helpers. No new dependencies or copied code.

The [terminal Rust reader](apps/terminal/src/language/index/rust.rs) uses the official [tree-sitter-rust 0.24.2](https://github.com/tree-sitter/tree-sitter-rust/tree/v0.24.2) grammar. The [MIT license notice](apps/terminal/notices/tree-sitter-rust.txt) is reproduced from the published crate. No external implementation was copied into the reader.

The [desktop Rust reader](apps/desktop/src/editor/rustLanguage.ts) uses [@codemirror/lang-rust 6.0.2](https://www.npmjs.com/package/@codemirror/lang-rust/v/6.0.2) and [@lezer/rust 1.0.3](https://www.npmjs.com/package/@lezer/rust/v/1.0.3). The [CodeMirror MIT notice](apps/desktop/notices/codemirror-lang-rust.txt) and [Lezer MIT notice](apps/desktop/notices/lezer-rust.txt) are reproduced from the installed packages. No parser implementation was copied into the reader.

[Rust workspace symbol lookup](apps/desktop/src/editor/workspaceSymbols.ts) uses the existing [Lezer Rust grammar](https://www.npmjs.com/package/@lezer/rust/v/1.0.3), Glimpse declaration visitor and native workspace scan. No new dependencies or copied code.

[Local record locking](apps/desktop/src-tauri/src/storage/records.rs) uses the existing Rust standard library [File locking API](https://doc.rust-lang.org/std/fs/struct.File.html#method.unlock). No additional dependencies or copied code.

[Rust block evidence](apps/desktop/src/editor/rustContext.ts) and [insights](apps/desktop/src/editor/rustInsights.ts) use the installed [CodeMirror Rust language](https://github.com/codemirror/lang-rust), Lezer syntax trees and Glimpse Context components. No new dependencies or copied code.

[Reviewed reload](apps/desktop/src-tauri/src/files/disk/reload.rs) uses Glimpse file session and workspace checks, [same-file](https://github.com/BurntSushi/same-file) and existing Tauri IPC. No new dependencies or copied source.

[Rust note scopes](apps/desktop/src/editor/rustNoteSymbols.ts) reuse the installed [Lezer Rust grammar](https://www.npmjs.com/package/@lezer/rust/v/1.0.3) and existing Glimpse note matching logic. No new dependencies or copied code.

[Portable themes](apps/desktop/src-tauri/src/settings/appearance/portable.rs) reuse the Glimpse file safeguards, [rfd](https://github.com/PolyMeilex/rfd), [Serde](https://serde.rs/) and [same-file](https://github.com/BurntSushi/same-file). No new dependencies or copied code.

[Rust block comparison](apps/desktop/src/editor/qualifiedRustBlocks.ts) uses existing Glimpse scope matching and the [Lezer Rust grammar](https://www.npmjs.com/package/@lezer/rust/v/1.0.3). No new dependencies or copied code.

[Terminal workspace search](apps/terminal/src/browser/find.rs) reuses Glimpse Quick Open, [ignore](https://github.com/BurntSushi/ripgrep/tree/master/crates/ignore), [rustix](https://github.com/bytecodealliance/rustix) and existing Unicode utilities. No new dependencies or copied code.

[Isolated source](apps/desktop/src/editor/IsolatedBlock.tsx) uses existing [CodeMirror](https://codemirror.net/) search, syntax and line number extensions and Glimpse Context ranges. No new dependencies or copied code.

[Terminal isolation](apps/terminal/src/viewer/isolation.rs) uses existing [Tree-sitter](https://tree-sitter.github.io/tree-sitter/) declaration spans and Glimpse rendering and navigation. No new dependencies or copied code.

[Rust Flow](apps/desktop/src/editor/rustFlow.ts) uses the installed [Lezer Rust grammar](https://www.npmjs.com/package/@lezer/rust/v/1.0.3) and Glimpse branch diagram components. No new dependencies or copied code.

[Tab display](apps/desktop/src/editor/readerDisplay.ts) uses existing [CodeMirror tab size](https://codemirror.net/docs/ref/#state.EditorState.tabSize) and Glimpse settings and profile storage. No new dependencies or copied code.

[Smart pairs](apps/desktop/src/editor/smartPairs.ts) uses [@codemirror/autocomplete 6.20.4](https://www.npmjs.com/package/@codemirror/autocomplete/v/6.20.4) directly. Its [MIT notice](apps/desktop/notices/codemirror-lang-rust.txt) is identical to the existing CodeMirror Rust notice.

[Rust focus ranges](apps/desktop/src/editor/focusRange.ts) reuse the existing CodeMirror Rust grammar and Lezer syntax tree with Glimpse scope checks. No new dependencies.

[Function context evidence](apps/terminal/src/language/evidence.rs) uses the existing Tree-sitter JavaScript, TypeScript, Python and Rust grammars. Site selection and navigation are Glimpse code.

[Editor actions](apps/desktop/src/editor/lineEdits.ts) reuse the existing [CodeMirror commands and search APIs](https://codemirror.net/docs/ref/). Fold review and boundary checks are original Glimpse code.

[Workspace symbol search](apps/terminal/src/browser/find/hit.rs) combines the existing Tree-sitter grammars with Glimpse folder traversal, result limits and file revalidation. No additional dependencies.

[Syntax issue navigation](apps/desktop/src/editor/syntaxIssues.ts) uses the installed CodeMirror language, state and view APIs and Lezer error nodes. No external diagnostic service or additional dependency.

[Terminal session resume](apps/terminal/src/browser/resume.rs) uses Rust standard library file handles, VecDeque and RandomState for in-memory change detection. No new dependencies.

[VS Code theme import](apps/desktop/src-tauri/src/settings/appearance/vscode.rs) implements a subset of the [VS Code color theme format](https://code.visualstudio.com/api/extension-guides/color-theme) with existing Serde, serde_json and rfd dependencies. Glimpse supplies the mapping and examples. No external theme assets or extension code are bundled.

[Rust call links](apps/desktop/src/editor/rustCalls.ts) use the installed CodeMirror and Lezer Rust grammar. Glimpse implements conservative same-file binding checks and reference navigation.

[Terminal Rust call resolution](apps/terminal/src/language/index/rust/links.rs) uses the existing [tree-sitter-rust 0.24.2](https://crates.io/crates/tree-sitter-rust/0.24.2) MIT grammar. Resolution and navigation rules are Glimpse code.

[Rust path analysis](apps/desktop/src/editor/rustPathSource.ts) uses Glimpse’s existing local resolver and the installed Lezer Rust parser. No new dependencies.

[Terminal call trees](apps/terminal/src/viewer/callers/paths.rs) use Glimpse’s local syntax indexes and existing Tree-sitter grammars. Tree traversal and keyboard navigation introduce no new dependencies.

[Rust supporting ranges](apps/desktop/src/editor/rustRanges.ts) reuse the existing CodeMirror and Lezer Rust syntax trees. Glimpse handles range validation and opt-in selection. No added dependencies.

[Branch details](apps/desktop/src/context/flow/BranchDetails.tsx) use existing local branch metadata and React. Glimpse generates the explanations and excerpts without a model or external assets.

[Terminal source insights](apps/terminal/src/language/insights.rs) use the existing Tree-sitter grammars and Glimpse evidence index. The local syntax checks and explanations are original Glimpse code.

[Python definition ranges](apps/desktop/src/editor/pythonRanges.ts) use existing CodeMirror and Lezer Python syntax trees and Glimpse local call resolution. No new dependencies.

[Python async insights](apps/desktop/src/editor/pythonAwaitInsights.ts) use the existing Python parser and local Glimpse call index. The explanation follows the Rust reader’s existing wording.

[Terminal Reading guide](apps/terminal/src/browser/guide.rs) uses Glimpse’s own desktop guide heuristics, terminal Quick Open eligibility checks and existing Rust utilities. No new dependencies.

[Preview density](apps/desktop/src/editor/preview.ts) uses existing CodeMirror folds and Lezer syntax trees. Native settings and profile validation reuse Serde. No additional dependencies.

[Reference reading levels](apps/desktop/src/editor/ReferenceEditor.tsx) reuse Glimpse’s reading projection and existing CodeMirror folding and selection APIs. No new dependencies.

[Terminal preview density](apps/terminal/src/viewer/reading.rs) uses Glimpse’s existing Tree-sitter statement index and reading projection. No new dependencies.

[Block treatments](apps/desktop/src/editor/blockTreatment.ts) reuse CodeMirror line decorations, Lezer syntax trees and Glimpse theme variables. The native preference uses the existing Serde implementation. No new dependencies.

[Selection copying](apps/desktop/src/editor/copySelection.ts) uses existing CodeMirror fold ranges, Glimpse line-ending serialization and the browser Clipboard API. No new dependencies.

[Terminal commands](apps/terminal/src/viewer/commands.rs) reuse Glimpse’s keyboard handlers and menu rendering. Actions are selected from a fixed list. No new dependencies.

[Guard summaries](apps/desktop/src/editor/multiGuardSummary.ts) use the existing Lezer JavaScript parser and Glimpse’s [session fixture](tests/fixtures/reader/session.ts). No external code or dependencies added.

[Reading search](apps/desktop/src/readingSearch.ts) uses React and existing Glimpse control labels and tab-width metadata. No new dependencies.

[Terminal jump history](apps/terminal/src/viewer/history.rs) uses existing Glimpse navigation and Rust standard library collections. No new dependencies.

[Declaration highlighting](apps/desktop/src/editor/declarationTokens.ts) uses existing CodeMirror and Lezer syntax APIs. Native validation reuses Serde and the existing VS Code theme subset importer. No new dependencies.

[Dependency map](apps/desktop/src/editor/diagram/DependencyMap.tsx) uses existing React and Context diagram patterns. [Batch lookup](apps/desktop/src-tauri/src/workspace/imports/lookup.rs) shares the workspace resolver, same-file identity checks and bounded text reader. No new dependencies.

[Rust module analysis](apps/desktop/src/editor/rustModules.ts) reuses the existing Lezer Rust grammar and binding checks. The [native resolver](apps/desktop/src-tauri/src/workspace/imports/rust.rs) reuses workspace file identity and text limits. No new dependencies.

[Inline summary widget](apps/desktop/src/editor/inlineSummary.ts) uses existing CodeMirror decorations and transaction APIs. Preference storage reuses Serde. No new dependencies.

[Import detection](apps/desktop/src/editor/importAtCaret.ts) uses the existing Lezer syntax trees and CodeMirror tooltips. The native reader rechecks file identity using same-file and existing workspace guards. No new dependencies.

[Imported reference navigation](apps/desktop/src/reference/ReferenceLink.tsx) builds on the existing CodeMirror keymap and import resolver. Native reference and attachment checks use same-file and the shared Rust reader. No new dependencies.

[Symbol trails](apps/desktop/src/editor/symbolTrail.ts) reuse the existing Lezer outline visitors and CodeMirror syntax tree. Profile storage reuses Serde. No new dependencies.

[Imported attachments](apps/desktop/src/editor/importAttachment.ts) reuse existing Lezer export resolvers, whole-line extraction, native workspace checks and the shared Rust text reader. No new dependencies.

[Import insights](apps/desktop/src/editor/importInsights.ts) reuse existing Lezer parsers, source facts and workspace import checks. No new dependencies.

Terminal guard and Python body corrections use existing Tree-sitter node traversal APIs and address review findings on #85 and #97. No new dependencies.

Review corrections for #1, #5, #52, #70 and #86 use existing CodeMirror navigation, Lezer syntax analysis and the local browser harness. No new dependencies.

[Reading progress](apps/desktop/src/editor/readingProgress.ts) tracks manual fold changes through existing CodeMirror state fields, fold effects and decorations. No new dependencies.

[Trade-off hints](apps/desktop/src/editor/tradeoffHint.ts) use existing local evidence, CodeMirror widgets, React disclosures and Serde settings. No new dependencies.

[Rust caller analysis](apps/desktop/src/editor/rustWorkspaceCallers.ts) reuses existing Lezer Rust parsing, bounded workspace scans and native sibling import verification. No new dependencies.

[Reading width](apps/desktop/src/editor/readerDisplay.ts) uses the existing CodeMirror theme and compartment APIs, CSS character units and Serde validation. No new dependencies.

Distraction-free mode uses the existing React workspace, command palette and CodeMirror toolbar. No new dependencies.

Workspace preview revalidation uses existing same-file identities, workspace scope checks and the shared Rust reader. No new dependencies.

[Search matching](apps/desktop/src-tauri/src/workspace/search/matcher.rs) uses the existing [regex](https://crates.io/crates/regex/1.13.2) crate (MIT or Apache-2.0) with escaped literal input. No new dependencies.

The platform guard follows existing workspace tests and addresses [review #126](https://github.com/AbdallaAdam26/glimpse/pull/126#discussion_r5078424125). No third-party code added.

[File symbol suggestions](apps/desktop/src/editor/localCompletions.ts) use existing [@codemirror/autocomplete](https://www.npmjs.com/package/@codemirror/autocomplete) 6.20.4 (MIT) and local Lezer outline visitors. No new dependencies.

The distraction-free scroll test uses browser requestAnimationFrame and existing Playwright fixtures. No external code added.

[Cursor appearance](apps/desktop/src/editor/cursorStyle.ts) reuses [CodeMirror drawSelection](https://codemirror.net/docs/ref/#view.drawSelection) and existing Serde preferences. No new dependencies or copied sources.

[Multi-file preview](apps/desktop/src/context/preview/ContextPreview.tsx) extends local range checks and uses the [Clipboard API](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API). No new dependencies or external source code.

The sequential copy fix uses the existing AbortSignal and Clipboard APIs. No third-party code added.

[Search path filtering](apps/desktop/src/editor/searchPath.ts) uses existing workspace traversal and native Rust and JavaScript substring operations. No third-party code added.

[Symbol kinds](apps/desktop/src/editor/symbolFilter.ts) group existing Glimpse outline labels. Path matching reuses the local workspace scanner. No dependencies or external code added.

[Caller map](apps/desktop/src/context/flow/CallerMap.tsx) uses Glimpse local caller analysis, React and SVG. No additional packages or external source code.

Caller activation regressions use existing Glimpse fixtures and Rust standard library filesystem operations. No external sources.

Caller activation reuses Glimpse import resolution, local parsers and existing Tauri session guards. No new dependencies or copied sources.

The workspace caller map reuses Glimpse SVG connectors, existing module eligibility rules and the local scan pipeline. No additional dependencies or borrowed code.

[Explanation validation](apps/desktop/src/intelligence/explanation.ts) uses Glimpse block snapshots, React, browser cancellation and plain text. No third-party code or new dependencies.

The [subscription policy](docs/PROVIDERS.md) references [OpenAI plan permissions](https://developers.openai.com/siwc/token-sharing-open-source), [Claude Code usage rules](https://code.claude.com/docs/en/legal-and-compliance) and [OpenCode ACP](https://opencode.ai/docs/acp/). No provider SDK or external code was added.

The [source review](apps/desktop/src/intelligence/SourceReview.tsx) reuses Glimpse source previews and local pattern checks. No third-party code or dependencies added.

Workspace consent uses Rust standard library Arc, Weak and atomic cancellation. No third-party code added.

The [offline request builder](apps/desktop/src-tauri/src/providers/request.rs) follows [OpenAI model selection and inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) and [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) using existing serde_json. No external source copied.

[Evidence extraction](apps/desktop/src/editor/explanationEvidence.ts) reuses the local block snapshot and Unicode clipping helpers. No external source or dependencies added.

Budget reservations use Rust standard library synchronization and integer accounting. No external code added.

The [stream parser](apps/desktop/src-tauri/src/providers/stream/mod.rs) follows the [Responses event reference](https://developers.openai.com/api/reference/resources/responses/streaming-events) and [HTML event stream specification](https://html.spec.whatwg.org/multipage/server-sent-events.html). No external code copied.

[Preview omissions](apps/desktop/src/editor/contextOmissions.ts) reuse Glimpse’s local warning detector. No external sources or dependencies added.

Stream item handling follows [OpenAI streaming events](https://developers.openai.com/api/reference/resources/responses/streaming-events) using existing Serde types. No external code copied.

Selection authorization combines the existing Glimpse consent, provider and stream modules. No additional libraries or external code.

Escaped request validation uses existing Serde JSON. No third-party code added.

The walkthrough reuses local parser facts, block snapshots and Glimpse React components. No external code added.

The structural citation regression uses synthetic code and existing validator logic.

The offline selection test uses a synthetic Unicode fixture and existing Serde JSON support.

[OpenCode Go](https://opencode.ai/docs/go/) and the [OpenCode API](https://opencode.ai/docs/console/api/) inform the subscription decision. See [the decision record](docs/OPENCODE-GO.md) for sources. No code copied.

OpenCode Go status uses the [Go decision record](docs/OPENCODE-GO.md) and existing workspace policy. No external code added.

Fallback observations reuse the existing Lezer syntax tree and CodeMirror document. No external code added.

The offline meter parser follows the [OpenCode Go usage contract](https://opencode.ai/docs/console/go/#usage). Glimpse uses its own test fixtures and freshness policy.

Original evidence instructions use the existing [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) schema.

Go consent uses the existing lease implementation and [documented Go destination](docs/OPENCODE-GO.md).

Evidence previews reuse Glimpse source extraction and the native synthetic selection fixture.

The diagram command uses existing Glimpse navigation and rendering components.

Python exception descriptions reuse the existing Lezer Python syntax tree.

The Go response parser uses [OpenCode inference metadata](https://opencode.ai/docs/console/api/inference/) and the [Messages API](https://platform.claude.com/docs/en/api/messages/create) as references. No provider code copied.

Request serialization follows [OpenCode inference](https://opencode.ai/docs/console/api/inference/) and [Messages](https://platform.claude.com/docs/en/api/messages/create). Tests use original synthetic code.

Citation navigation reuses the existing selection validator and original Unicode fixtures.

Rust observations use the existing Lezer Rust syntax tree. No new libraries.

Context resizing shares the existing reference split interaction. No external code added.

The selection timer follows the [intelligence specification](docs/INTELLIGENCE.md) and uses browser APIs.

The [OpenCode account permissions](https://opencode.ai/docs/console/api/) and [usage documentation](https://opencode.ai/docs/console/go/#usage) inform the local session checks.

Native import forwarding uses existing regex and file identity checks. No external code added.

Diagram expansion uses existing Glimpse rendering and layout components.

The native gate uses Glimpse session handles and the [documented authorization contract](docs/PROVIDERS.md#account-and-authorization-binding).

Forwarded definitions reuse the existing Lezer parser and workspace resolution logic. No external code added.

Go access copy follows the [documented provider decision](docs/OPENCODE-GO.md) and the [Go guide](https://opencode.ai/docs/console/go/).

Native selection filtering follows the existing [editor warning heuristics](apps/desktop/src/editor/sourceWarnings.ts) with Rust regex. Test values are synthetic.

Promise observations use the existing Lezer parser and local binding resolution.

The comparison toggle uses the existing Glimpse theme preview and draft history.

Context colors reuse the existing palette, contrast checks and version 1 theme file format.

The native and editor checks share original synthetic placeholder examples. No external code added.

Workspace history reuses existing file loading, discard prompts and position tracking.

Catalog parsing follows [OpenCode inference model lists](https://opencode.ai/docs/console/api/models/#inference-model-lists) with original synthetic fixtures.

Conditional summaries reuse the Lezer syntax tree and existing expression helpers.

Source review actions reuse editor navigation and local warning classification.

The conservative catalog checks reference [OpenCode model lists](https://opencode.ai/docs/console/api/models/#inference-model-lists) and [Go privacy](https://opencode.ai/docs/console/go/#privacy).

Conditional diagrams reuse existing Lezer parser and Glimpse flow components.

Resolver status uses existing Glimpse validation, browser timers and AbortController.

Evidence disclosure uses existing React and Glimpse navigation primitives.

Budget regressions use Rust standard library synchronization and the existing local ledger.

Python conditional analysis reuses the existing Lezer Python parser and shared branch-flow view.

Retry handling reuses existing workspace checks and browser cancellation APIs.

Model checks use the [Responses event reference](https://developers.openai.com/api/reference/resources/responses/streaming-events) and existing synthetic stream fixtures.

Context stepping uses existing React components and CodeMirror block navigation. The controls and synthetic navigation fixtures are original work with no additional dependencies.

The ChatGPT parser reuses the existing Go JSON visitor built on Serde. Event framing references are in docs/PROVIDERS.md. No new dependencies or external implementation code.

Exception walkthroughs reuse the existing Lezer JavaScript syntax tree and CodeMirror document positions. No additional dependencies or external code.

Claim comparison uses JavaScript string normalization and a local Set. Tests use synthetic explanations without external material.

Evidence row preferences reuse existing React controls and Serde settings validation. No new dependencies or external code.

Source line previews use CodeMirror state fields, effects and decorations alongside React focus and pointer events. No additional dependencies or third-party code.

The diagram and walkthrough interactions use existing React events and the editor’s CodeMirror line decoration. No external code or dependencies were added.

The same-file diagram previews reuse existing evidence controls and CodeMirror decorations without new dependencies.

Request cancellation uses the existing browser AbortController and React state. All resolver fixtures are synthetic.

Return fallback summaries reuse existing Lezer syntax trees and conditional summary helpers, with original synthetic tests.

Source review uses the existing TextEncoder byte measurement and normalized block snapshot. No new dependencies or external code.

Python fallback summaries reuse the existing Lezer parser and Python expression helpers with original fixtures.

Shortcut matching uses existing Glimpse command metadata and JavaScript string operations. No third-party code was added.

Entry suggestions use existing verified workspace reads, Serde and original local ranking rules. No external implementation or additional dependencies.

Related filename ranking is original code using existing workspace listings and the Quick Open picker. No new dependencies.

Validation feedback reuses the local explanation contract and original offline regression fixtures. No external implementation or dependencies.

Workspace level storage reuses the existing pin identity, locking and record helpers, Serde and React preferences. No external implementation code or dependencies were added.

The history picker reuses Glimpse’s session visits and Quick Open components. No external code or dependencies were added.

Rust fallback summaries use the existing Lezer parser. The layout regression uses the existing Chromium test harness. No new dependencies.

Issue listing reuses existing CodeMirror and Lezer parsing, excerpt helpers and the Glimpse picker. No new dependencies or external code.

Sensitive-assignment checks extend the existing Rust and JavaScript matchers. The fixtures are synthetic and contain no credentials or new external code.

The block summary picker uses existing CodeMirror and Lezer parser evidence, local summary helpers and Glimpse picker controls. No external code or dependencies were added.

The observation filters use existing local parser insights and React picker controls. No new dependencies or external implementation code.

Local calls reuse parser-backed Context facts, exact CodeMirror offsets and the existing picker. No additional dependencies or external implementation code.

The shortcut builds on Glimpse reading controls and browser keyboard events with original synthetic tests. No new dependencies or external code.

Reference selection restoration uses the existing CodeMirror EditorView focus API. The regression fixtures are original.

Local definition navigation uses existing Glimpse parser facts and the keyboard picker. Tests use original synthetic examples. No new dependencies or copied external code.

The session-only explanation preference uses existing Glimpse React reading controls and the explanation lifecycle. All fixtures are synthetic. No new dependencies or copied external code.

Returned method chain summaries use the existing Lezer syntax tree and Glimpse source ranges. No external code or new dependencies were added.

Context omission review uses existing Glimpse preview controls and synthetic clipboard fixtures. No new dependencies or external code were introduced.

Delayed import review uses React functional state updates and the existing mock clipboard. Both race regressions use synthetic source.

The excluded range list reuses the Glimpse context manifest and disclosure components. Tests use synthetic source and mocked IPC. No external code or dependencies added.

Python chain summaries reuse Glimpse parser helpers and the existing Lezer tree. Fixtures are synthetic. No new dependencies or copied external code.

Loop steps reuse the existing Lezer syntax tree and Glimpse walkthrough. Synthetic fixtures include comment-like text to check parser exclusions. No external code or new dependencies.

Two-hop definition navigation extends Glimpse’s existing Rust import resolver, Lezer export checks and reference view. All new fixtures are synthetic. No new dependencies or copied external code.

Rust loop steps reuse the existing Lezer parser and Glimpse Rust walkthrough. Tests use synthetic source, including comments and strings that resemble loops. No new dependencies or external code.

Walkthrough command navigation reuses Glimpse’s parser steps, disclosure and command palette. The browser fixtures are synthetic. No external code or new dependencies.

Custom reading shortcuts extend Glimpse’s existing editor controls, React settings and Serde profile format. Fixtures are synthetic. No external code or dependencies were added.

Graphite, Ink Blue, Warm Paper and Silver Mist are original Glimpse palettes. They use the existing Appearance Studio controls and color format. No third-party theme files or dependencies added.

The visible evidence rule uses ECMAScript Unicode property escapes and Glimpse’s existing provider instructions. Regressions use synthetic text. No provider output, credentials or external code were added.

Bookmark navigation reuses the existing Glimpse picker, local note validation and anchor resolution. Browser tests use synthetic files and mocked storage. No third-party code or dependencies were added.

Case-insensitive symbol search reuses the existing Rust regex crate, ECMAScript regular expressions and Glimpse search controls. Tests use synthetic source. No new dependencies or copied code.

Sequential loop observations use existing Glimpse Lezer syntax and editor context helpers. The fixtures are synthetic. No external code or dependencies were added.

Context panel identity fixes use existing React key semantics and the Glimpse workspace fixture. No new dependencies or external code.

Loop timing explanations reuse the existing Lezer Python and Rust syntax trees and Glimpse source evidence controls. Fixtures are synthetic. No new dependencies or external code.

Jump history uses the existing CodeMirror selection and scroll snapshot APIs, React and the Glimpse picker. Navigation tests use original synthetic fixtures. No new dependencies or copied code.

Package entry hints use existing Serde and serde_json dependencies and original Glimpse scan logic. Tests use original synthetic manifests.

Exact declaration filtering uses existing Glimpse parsers and JavaScript literal matching. Synthetic fixtures are original.

The shared evidence instructions and multi-statement fixtures were written for Glimpse. Existing Serde request serialization is unchanged.

The read-only focus fix uses existing CodeMirror view APIs and the DOM Selection API. The keyboard regression is original.

Citation previews reuse the Glimpse caller excerpt utility and React event handlers. The long-line and Unicode fixtures are original.

Switch flow diagrams reuse existing Lezer grammar nodes, CodeMirror text coordinates and Glimpse Flow components. The parser and synthetic switch examples are original.

Case excerpt anchoring uses existing Lezer keyword positions and an original synthetic regression with quoted and commented case labels.

Panel placement uses the existing Glimpse split handle and Serde settings patterns. Browser and native fixtures are original.

Switch summaries reuse Glimpse Flow and Lezer syntax. Explanations and synthetic fixtures are original.

Flow preview positions use existing Lezer nodes and CodeMirror line offsets. Decoy strings and boundary regressions are original synthetic fixtures.

Rust match diagrams reuse existing Lezer Rust syntax and Glimpse Flow components. The syntax checks and synthetic examples are original.

Header checks extend the existing Glimpse warning patterns and Rust regex dependency. Synthetic header examples contain only inert fixture values.

Python match diagrams use the existing Lezer Python grammar and Glimpse Flow components. Parsing logic and synthetic fixtures are original.

The Imports view uses the existing Glimpse context bindings, digest and picker. Tests use original synthetic source fixtures.

Block selection uses existing Glimpse context ranges and CodeMirror selection and navigation APIs. Regression fixtures are original.

Explanation typography uses existing Glimpse profile storage, Serde and CSS custom properties. Browser and native fixtures are original.

Block matching reuses existing Glimpse range checks and CodeMirror multiple selections. Synthetic test fixtures are original.

Current symbol note filtering uses existing Glimpse note anchors and original synthetic regression fixtures. No external code added.

Guard binding flow reuses the Glimpse session fixture and existing CodeMirror syntax trees. Additional synthetic cases are original.

Duplicate-field validation is original TypeScript with synthetic cases informed by existing Glimpse Rust provider rejection tests.

Walkthrough positioning uses existing Glimpse parser facts and original synthetic long-line regressions.

Walkthrough observations use existing Glimpse parser insights, the session fixture and original synthetic cases.

Single-guard diagrams reuse Glimpse parser helpers, the session fixture and original synthetic regression cases.

Guard behavior uses existing Lezer syntax helpers and original synthetic cases including the Glimpse session fixture.

Atlas API is original demonstration code adapted from the Glimpse session fixture. Native resolution and browser checks use existing project helpers.

Opening imports from Peek reuses Glimpse workspace navigation and original synthetic fixtures. No external code added.

Imported behavior uses existing Glimpse parser observations and original synthetic browser fixtures.

Split assignment checks use existing Glimpse source guards and original synthetic placeholders in offline tests.

Object guard explanations reuse Glimpse parser helpers and original synthetic cases including the Atlas fixture.

Syntax expansion uses selectParentSyntax and defaultKeymap from [@codemirror/commands 6.11.2](https://www.npmjs.com/package/@codemirror/commands/v/6.11.2) (MIT) and existing Glimpse navigation helpers.

Native evidence validation uses the existing Glimpse explanation contract, shared synthetic selection fixture and installed regex and serde_json libraries.

Recent file navigation uses Glimpse workspace history and original synthetic browser tests.

Rust test navigation uses original path matching and synthetic fixtures. No new dependencies or external code.

File summaries reuse the existing CodeMirror 6 decorations, state and folding APIs with the local block digest. Original integration and synthetic tests, no new dependencies.

Rust return summaries use the existing Lezer Rust syntax tree and CodeMirror document. Original extraction rules and synthetic tests.

Context reading order and focus tests use the original Atlas API fixture and existing browser harness. No external code or new dependencies.

Comparison explanations use existing branch flow and local walkthrough evidence with the original session fixture. No new dependencies or external code.

Peek navigation reuses the existing Glimpse export resolver and Atlas fixture. No new dependencies or external code.

Default expression summaries use the existing Lezer syntax tree with original rules and synthetic tests. No external code or new dependencies.

Explore sample bundles the original Glimpse session.ts reader fixture as text and uses the existing CodeMirror reader. No external code or new dependencies.

The local behavior disclosure uses the existing Glimpse insight component and native HTML details. No third-party code added.

Explanation prose validation uses the existing Rust regex dependency and JavaScript Unicode properties with original synthetic cases. No external code added.

Responsive Flow layouts use original CSS grid and SVG geometry with browser ResizeObserver. No new dependencies or external assets.

Flow explanations reuse existing local parser observations, source snapshots and original synthetic cases. No third-party code added.

File summary hints reuse the existing CodeMirror decorations, Glimpse digest and original session fixture. No external code added.

Outline summaries reuse the Glimpse block digest, React and existing CodeMirror integration with original synthetic tests. No new dependencies.

The saved placement extends the existing Serde settings enum and React controls. Original tests use temporary settings and browser fixtures. No new dependencies.

Block reveal uses the existing CodeMirror language, state and view packages and React DOM. No new dependencies or external code.

Numeric guard explanations reuse the existing Lezer syntax tree and local binding and guard checks. Sample navigation uses existing React and editor actions. No external code added.

Explanation request stability uses existing React hooks and local selection validation. No additional dependencies or third-party code.

On-demand evidence reuses existing React controls and Serde settings serialization. No new dependencies or external code.

Peek continuation reuses the existing local export resolver and React reader state. No new dependencies or external code.

JSON fallback explanations use the existing parser bindings and syntax helpers. No new dependencies or external code.

Imported source highlights reuse the existing React evidence handlers and local excerpt mapping. No new dependencies or external code.

JSON parsing diagrams reuse existing Lezer syntax helpers and React Flow view components maintained in this repository. No external code added.

Provider excerpt highlights use React text rendering, HTML mark and existing local excerpt helpers. No external code added.

Citation clipping now shares the existing local caller excerpt helper. No new dependencies or external code.

The Context entry point uses existing local digest and picker components. No new dependencies or external code.

File summary source navigation reuses existing CodeMirror folded ranges and local digest and jump helpers. No external code added.

Reading-level selection preservation uses CodeMirror view position APIs and browser Selection methods. No new dependencies or external code.

The wrap command uses the existing CodeMirror display preference and React command palette. No external code added.

Saved summary comparison uses the existing local syntax, qualified block matching and React disclosure. No external code or dependencies added.

Call path previews reuse existing CodeMirror and Lezer analysis and React portals. No external code or dependencies added.

Local calls reuse Glimpse’s existing block digest and picker. No external code or dependencies added.

Pipeline summaries reuse Glimpse’s existing Lezer syntax helpers. No external code or dependencies added.

Declaration disclosure reuses existing React, CodeMirror and local syntax helpers. No external code or dependencies added.

Object return summaries use existing Lezer syntax nodes. No external code or dependencies added.

Focus styling uses existing CodeMirror focus state and CSS media queries. No external code or dependencies added.

File bar icons are original SVG paths. No external assets, code or dependencies added.

Toolbar layout reuses existing CSS container queries. No external code or dependencies added.

Promise.allSettled observations use existing local syntax and binding checks. No external code or dependencies added.

Observation comparison reuses local syntax analysis, citation checks and the existing disclosure. No external code or dependencies added.

Sample editing reuses the bundled session fixture, CodeMirror, comparison and discard components. No external code or dependencies added.

Summary placement uses existing CodeMirror measurement APIs and CSS sticky positioning. No external code or dependencies added.

Context search reuses the existing picker, focus hint and local block digest with an original SVG icon. No external assets or dependencies added.

Observation navigation reuses the local block digest, source ranges and React disclosures. No external assets or dependencies added.

docs/desktop-preview.png is an original Chromium capture of Glimpse using tests/fixtures/reader/session.ts. No external artwork or third-party code added.

Sample search reuses existing local navigation and block picker code. No new dependencies or external code added.

The focus regression uses existing Playwright locators and the desktop test fixture. No external code or dependencies added.

Workspace reading level coverage uses the existing Glimpse test fixture and synthetic TypeScript files. No new third-party code or dependencies.

Editor interaction changes use existing CodeMirror 6 APIs and Glimpse theme tokens. No new dependencies or third-party code.

OpenCode Go budget analysis references [Console budgets](https://opencode.ai/docs/console/budgets/) and the [Budget policies API](https://opencode.ai/docs/console/api/budget-policies/). No external source code was copied.

Shell controls use Glimpse theme tokens, browser layout APIs and existing Playwright fixtures. No new dependencies or third-party code.

Manual explanation review reuses the existing Glimpse response schema, workspace checks and source insights. No additional dependencies or external code.

Call preview positioning uses existing Glimpse components, theme tokens and browser layout APIs. No new dependency or external code.

Recovery draft layout uses the existing Glimpse preview and browser CSS. No new dependencies or external code.

Quick Open uses the existing Glimpse picker and browser layout APIs. No external source or dependency added.

The Go transport uses [reqwest 0.13.5](https://github.com/seanmonstar/reqwest) under MIT or Apache-2.0 with native TLS. [Provider notes](docs/PROVIDERS.md) and [Codex connection review](docs/CHATGPT-CONNECTION.md) link to the official API and billing references. No external code was copied.

Call path navigation reuses Glimpse’s Context history and browser focus APIs. No new dependencies or third-party code.

The resize correction uses the existing CodeMirror 6 view plugin interface and ResizeObserver. No new dependency or external source.

The guarded exchange connects existing Glimpse provider and workspace code. No additional dependencies or third-party source.

Response recovery uses Glimpse’s existing explanation validator and synthetic clipboard fixtures. No external code or dependency added.

Appearance layout changes use existing Glimpse theme controls and browser CSS. No third-party source or dependency added.

Diagram entry uses React layout effects and the existing Glimpse keyboard controls. No external source or dependency added.

Provider access documentation cites the [OpenCode inference API](https://opencode.ai/docs/console/api/inference/) and [Go routing documentation](https://opencode.ai/docs/console/harnesses/). No external source code added.

Flow overview uses existing Glimpse branch analysis and browser layout APIs. No new dependency or external code.

The AI access layout uses existing Glimpse review controls and theme tokens. No new dependencies or third-party code.

Prompt cancellation uses browser focus APIs and the existing synthetic workspace fixtures. No additional dependencies or third-party code.

Consent revalidation uses the existing Glimpse lease and transport. No external source or dependency added.

[Glimpse design decisions](docs/DESIGN-SYSTEM.md) cite public [Cursor](https://cursor.com/changelog/2-0) and [Dia](https://www.diabrowser.com/) visuals as composition references. No reference assets or source code were incorporated.

Reading controls use Glimpse’s existing toolbar, theme tokens and CSS container queries. No third-party code or dependency added.

Source review uses existing Glimpse scanners and synthetic placeholders. No third-party code or dependencies added.

Reading settings use existing Glimpse components and CSS. No dependencies or external source added.

Focus handling uses browser events and Glimpse’s synthetic file fixtures. No third-party code or dependency added.

Context and source review use existing Glimpse components and styles. No additional dependencies or copied assets.

Folder guidance and filter recovery use existing Glimpse controls and browser APIs. No new external assets or dependencies.

Request timeouts use the existing [reqwest 0.13.5 blocking API](https://docs.rs/reqwest/0.13.5/reqwest/blocking/struct.RequestBuilder.html#method.timeout). Tests use synthetic fixtures. No third-party code was copied.

Recovery uses native disclosure controls, existing Glimpse UI styles and synthetic Playwright fixtures. No new dependencies or external assets.

Disk verification reuses Glimpse’s existing snapshot reader and same-file handles. No new dependencies or copied code.

Toolbar layout uses CSS flex wrapping and the existing Glimpse reading controls. No external code or assets added.

Manual handoff uses existing Glimpse validation, browser disclosure controls and a simulated clipboard for tests. No new external dependencies.

OpenCode Go details use existing Glimpse styles and the billing references in [the Go integration notes](docs/OPENCODE-GO.md). No copied UI or new dependencies.

The compact toolbar is original Glimpse UI. [Design notes](docs/DESIGN-SYSTEM.md) cite Cursor and Dia references and distinguish observed behavior from design choices. No external product screenshots, icons or code included.

Symbol trail navigation and focus styling use existing Glimpse components and browser APIs. No new assets or dependencies.

The Find and Replace presentation styles the existing CodeMirror search panel. [CodeMirror search](https://github.com/codemirror/search) is MIT licensed. No third-party code or assets copied.

Diagram resizing uses browser ResizeObserver and existing Glimpse components. No copied assets or new dependencies.

Appearance controls use existing Glimpse tokens and native HTML inputs. The [design guide](docs/DESIGN-SYSTEM.md) documents visual references. No third-party product assets or source code added.

Access review reuses Glimpse’s existing disk check and React context. Synthetic fixtures simulate native replies. No third-party code or dependencies added.

Context navigation uses the existing CodeMirror EditorView coordinate API and Glimpse styles. No new dependencies or copied assets.

These tests use existing Playwright fixtures and CodeMirror document access. No added dependencies or external code.

The workflow documentation and recovery test use existing Glimpse components and fixtures. No new external material was added.

Appearance spacing and Reading focus behavior use existing Glimpse styles and React event handlers. No new assets or dependencies.

Context uses native details elements and existing Glimpse source links. Tests use synthetic local fixtures. No new dependencies or outside assets.

The preview fix uses the existing CodeMirror editor and browser scroll events. The regression test uses synthetic source and adds no dependencies.

OpenCode Go integration follows the [usage and billing controls](https://opencode.ai/docs/console/go/) and [inference metadata](https://opencode.ai/docs/console/api/inference/#cost) documentation. Uses the existing reqwest dependency.

Uses the existing [CodeMirror view and fold APIs](https://codemirror.net/docs/ref/) and local synthetic fixtures. No new dependencies or assets.

Uses existing Glimpse evidence, native disclosure controls and local test fixtures. No new dependencies or assets.

Reuses the original Glimpse Silver Folio mark and local SVG icon components. No third-party artwork or new dependencies.

Uses [uuid](https://crates.io/crates/uuid) and [zeroize](https://crates.io/crates/zeroize) under MIT or Apache-2.0. Provider contracts follow [OpenCode Go](https://opencode.ai/docs/console/go/) and [Messages](https://platform.claude.com/docs/en/api/messages/create).

Uses existing Tauri IPC and the [OpenCode Go controls](https://opencode.ai/docs/console/go/#usage-beyond-limits). No new frontend dependencies or assets.

Uses existing CodeMirror geometry and browser ResizeObserver support. No new dependencies or external assets.

Uses the existing [CodeMirror search extension](https://codemirror.net/docs/ref/#search) with Glimpse controls. No new dependencies.
