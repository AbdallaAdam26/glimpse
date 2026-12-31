# Glimpse Desktop

A single-file editor built with Tauri 2, React, TypeScript and CodeMirror 6.

## Explain

Press F8 with the cursor in a function. Choose **Reading → Explain style** to change how Glimpse leads the explanation. Editorial pairs a written guide with source links and an expiry timeline where applicable. Visual leads with decisions and outcomes. Interactive lets you explore supported numeric comparisons and session expiry checks without executing project code. Other functions get a written explanation.

Use the **Connections** and **Source evidence** icons in the panel header in any style. Escape returns to the explanation.

## Run

Use Node 24.24.0 (see `.nvmrc`), npm 11.21.3, Rust and the [Tauri 2 platform prerequisites](https://v2.tauri.app/start/prerequisites/). The native commands require the Core project in `apps/desktop/src-tauri`. From the repository root, run

```sh
cd apps/desktop
npm ci
npm run tauri:dev
```

The local CLI merges `dev.config.json` to start Vite on `http://localhost:1420`. Leave the port free. Running `npm run dev` by itself previews the startup screen in a browser. Native file access requires Tauri.

Open a local file with **⌘O** on macOS or **Ctrl+O** elsewhere. Edit and save with **⌘S** or **Ctrl+S**. Opening another file or closing the window prompts before discarding unsaved changes. Canceling the picker keeps the current buffer. For optional local drafts, see [Recovery drafts](#recovery-drafts).

The file bar keeps **Context** (F8) beside the filename and path or symbol breadcrumbs. Hover over an icon or Tab to it for its name and available shortcut. The icons open **Outline**, **Notes** (F9), **History**, **Folder**, **Reading** and **Commands**. In windows 336 px wide or narrower, find **History** and **Folder** under **More**. Escape closes More and leaves Context open.

A dot beside the filename marks unsaved edits. Hover over the name or dot to see **Unsaved**. Saving clears the dot when all edits have reached disk. A separate dot on Notes marks a draft or a note save in progress.

## Explore sample

Choose **Explore sample** on the start screen to read the bundled [session.ts](../../tests/fixtures/reader/session.ts) in Preview. The sample opens at `validateSession` with file summaries on. Press **F8** to inspect the guards, or select a summary to open that function’s Context. Use **Shift+Enter** or **Shift+click** on a summary to reveal its source directly. With trade-off hints enabled, activate the marked `readCache` summary to inspect the JSON parsing risk. Choose **Diagram → Flow** to trace the branches and **Show source** to reveal the cited line.

From **F8**, choose the search icon beside the block arrows to **Browse block summaries**. Switch to **Trade-offs**, search for `JSON.parse` and press Enter to see the cited line in `readCache`. **Back** returns to your original caret. Between functions, the same action appears below the caret guidance. Search uses the current sample text, including temporary edits. Escape cancels the search and returns focus to Context.

The sample starts read-only. Choose **Edit copy** to work in memory at Source level. In `validateSession`, change `return expiry > now` to `return expiry >= now`. The file summary updates immediately. Press **F8** and open **Changes from original** to compare the current evidence with the bundled sample. Follow the current summary to its guard, press **Alt+←** to go back, then inspect **Diagram → Flow** for the updated final comparison. Use **Undo** to reverse the edit.

**Reset** discards the copy and its undo history and returns to the original read-only Preview. **Close sample** returns focus to the start screen. Escape dismisses the active tool or Context first. Reset and close ask for confirmation when the copy differs from the original. The sample cannot be saved. You can copy source in either mode and cut or paste in the editable copy. **F8 → Preview context → Copy selected context** copies the preview only when you choose it. It opens no disk file, loads no notes or recovery data and saves no preferences.

## New File

Press **⌘N** on macOS or **Ctrl+N** elsewhere, or choose **New File** in Commands at startup or while editing. Choose a new name in an existing folder in the native Save dialog. Existing files are never overwritten. If the current source or a note draft has unsaved changes, confirm the switch first. Canceling either step or encountering an error keeps the current document, undo history and draft.

Glimpse creates an empty standalone file and focuses it at **4 · Source** so you can type immediately. This leaves your default reading level and selected workspace unchanged, even if the destination is inside that workspace. Save normally with **⌘S** or **Ctrl+S**. The first save after typing adds the empty version to History. New File is unavailable in read-only mode or while focus is in the reference pane. See [native creation checks](src-tauri/README.md#new-file).

## Commands and Quick Open

Press **⌘K** on macOS or **Ctrl+K** elsewhere, or choose **Commands** at startup or the **›_** button in the file bar. Search by action or category, or type a shortcut such as **F8**, **Ctrl+P** or **Cmd+P**. Both modifier spellings find Quick Open on either platform. Include **Shift** for Go to Symbol. **F6** lists the reading shortcuts that start with it. The palette shows the actual platform binding for each available action. The palette offers file and folder actions, Reading settings and Appearance. With a file open, it also offers Find, Undo, Redo, Notes and session history. Save appears for unsaved source. JavaScript, TypeScript, Python and Rust files add reading levels, block navigation, folds, Outline and block Context.

With a file open, choose **Enter distraction-free mode** in Commands to hide the pin row, most file actions and the main editor toolbar. Use **Commands** for Reading settings, History and other tools. In supported code, **F6** reveals reading controls and **Escape** returns to the editor. Outline keeps its controls visible. **F8** opens Context and **F9** opens Notes from the primary pane. Your edits, drafts, folds and reference stay open. Unsaved and read-only indicators, warnings and discard prompts remain available.

Choose **Exit** in the file bar or **Exit distraction-free mode** in Commands to restore the controls. The mode starts off for each opened document and stays out of preferences and profiles.

In **F8 → Evidence**, use the search icon beside Previous and Next block to **Browse block summaries** by name or behavior. At an import or between functions, the same action appears below the caret guidance. Pick a function to see its Context, then choose **Back** to return to the original caret. Escape dismisses the picker without leaving Context or moving the caret.

Press **F6** then **B** (default) in the editor or choose **Browse block summaries** in Commands to skim named functions and methods in the current JavaScript, TypeScript, Python or Rust file. Type part of a name or sentence to filter. ↑ and ↓ move through the list. Enter jumps to the declaration, and Escape leaves your selection and folds in place. This works in read-only mode and with the active-block summary turned off.

When the local parser finds supporting evidence, switch from **Summaries** to **Strengths** or **Trade-offs**. Each result shows one observation and its source line. Press Tab from search and use ← or → to switch views. Shift+Tab returns to search. Your query filters both names and observations. Enter jumps to the cited evidence. When you start from Context, the matching local Strengths or Trade-offs section opens if the results are complete and the observation still matches that function and line. **Back** returns to your previous caret. Switching views reuses the same analysis.

**Local calls** appears when the parser links calls to definitions in this file. Each row shows the caller → callee, call line and definition line. Search by either name or by words in the called function’s local summary. The summary appears beside the definition line only when the current results are complete and identify a unique matching declaration. Click or press Enter to jump to the call site. Press **Shift+Enter** from search or the view controls to jump to the verified definition, using its line when the exact identifier position is unavailable. Repeated calls to the same definition on one line share a row. The list includes up to 12 calls per block and omits unresolved and external calls.

**Imports** appears when the parser links a block to a supported import in this buffer. Search by function or method name, imported name, alias or module specifier. Click or press **Enter** to jump to the import statement. **Shift+Enter** jumps to the block declaration. The view shows up to 12 distinct bindings per block and marks partial results. It reuses local syntax evidence without opening other files or resolving modules at runtime.

The list reads the current buffer locally on demand, including unsaved and folded source. A block without a supported summary shows its name and line alone. The list covers up to 100 blocks and marks partial results. An incomplete parse or an oversized buffer can make the list unavailable. Editing closes the list so an old position can’t be selected.

Choose **List syntax issues** in Commands to search local parser recovery points by excerpt, line or `line:column`. The list uses one-based lines and UTF-16 columns. Press Enter to reveal the selected position, including inside a fold, or Escape to return without moving. Editing the source invalidates the list. These results come from the parser alone and exclude compiler diagnostics.

Choose **Next syntax issue** or **Previous syntax issue** to jump between places where the local Lezer parser recovered from unexpected or missing syntax. Both commands inspect the current JavaScript, TypeScript, Python or Rust buffer, including unsaved edits, and work in read-only mode. Navigation wraps at either end. Each stop reports a line and column.

A recovery point can follow the original mistake, and one mistake can produce several stops. The parser can miss errors and does no type checking or code execution. **Parser check incomplete** means the syntax tree was unavailable or the check exceeded its limits of 256,000 UTF-16 code units, 100,000 tree nodes or 512 distinct positions.

In the primary editor, choose **Move line up**, **Move line down**, **Copy line up**, **Copy line down**, **Indent more** or **Indent less** to edit the current line or selected lines. **Toggle comment** is available for JavaScript, TypeScript, Python and Rust. If an edit would touch folded code, review the revealed lines and run the command again to edit. These commands require editing mode. Changes stay in the buffer until you save.

Choose **Expand syntax selection** in Commands or press **⌘I** on macOS or **Ctrl+I** elsewhere in the primary JavaScript, TypeScript, Python or Rust editor. Repeat to select progressively larger enclosing syntax, even outside a function. The palette offers the command for a single caret or selection when the parser finds a larger enclosing range. Only intersecting folds open. **Go Back** restores the previous selection. This works in read-only mode and preserves source edits and undo history.

Choose **Reveal current block** in Commands to unfold the current JavaScript, TypeScript, Python or Rust function or method in place. It preserves your caret or selection, reading level, other functions’ folds and undo history. From Outline it resumes the previous code view. The command is available in read-only mode and requires hidden source, a single caret or contained selection, and a complete verified block in the primary editor.

In **F8 Context**, activate the declaration above the explanation to jump to its source and reveal the full block when eligible. **Go Back** returns to your previous position or selection. If the block cannot be verified for unfolding, the declaration still works as a line jump.

Choose **Select current block** in Commands to select the enclosing JavaScript, TypeScript, Python or Rust function or method in the primary editor, including folded source. Only overlapping folds open. **Go Back** returns to the previous position. This works in read-only mode and leaves the clipboard and source unchanged. It requires a single selection, a verified block and a complete parse of the entire file within 128,000 UTF-16 units. F8 can still show a valid block when unrelated syntax errors or file size prevent selection.

**Select matches in current block** uses the same block checks. Select a single nonempty span on one line inside the block. The command selects every exact, case-sensitive occurrence of that text in the block, including matches inside strings, comments and longer names. It requires 2–100 matches and rejects overlaps. Your original selection stays primary with its direction preserved. Only folds containing matches open. **Go Back** restores the original selection. This is a text selection command with no symbol lookup or automatic edits. Typing in editing mode replaces all selected matches together.

**Select next occurrence** selects the word at the caret. Run it again to add the next match of the selection. This also works in read-only mode. When editing, typing replaces all selected matches together.

Select one nonempty range in the primary editor, then open Commands with **⌘K** or **Ctrl+K**. Both copy actions work in read-only mode and plain text.

- **Copy visible selection** skips folded source and generated labels. It inserts a line break where a gap would join separate fragments.
- **Copy exact selection including folds** sends the complete selected source to the clipboard, including hidden text and the buffer’s line endings.

Feedback reports the selected lines and how many folds were omitted. An empty selection or multiple selections leave the clipboard unchanged. The commands are unavailable from the reference pane. Ordinary **⌘C** or **Ctrl+C** keeps its existing behavior.

Press **⌘P** or **Ctrl+P** for **Quick Open**. If no folder is selected, choose one in the native picker. Each opening requests one bounded list of relative paths. Typing searches that list locally. Exact filenames and paths rank first, followed by prefixes, substrings, words and letters in order. **Partial results** means the scan hit a limit. Use **Folder** to browse a specific directory. There is no background index. See [native Quick Open limits](src-tauri/README.md#quick-open).

With an empty search, **Quick Open** lists up to five previous files from this workspace session first, nearest back first. Only paths in the fresh listing qualify. Choosing one of these shortcuts restores its reading position where possible and keeps **Next workspace file** available. Typing uses the normal filename ranking and opens a file as a new visit.

For a JavaScript, TypeScript, Python (`.py`) or Rust (`.rs`) workspace file, choose **Commands → Find related tests or source**. The picker suggests filenames from the same bounded listing as Quick Open. It matches colocated or mirrored names such as `price.ts` and `price.test.ts`, or `calc.py` and `test_calc.py`, in either direction. It never runs tests or reads file contents to find matches. Select a file to open it, even when there’s only one suggestion.

For Rust, `src/auth/session.rs` or `src/auth/session/mod.rs` suggests `src/auth/session/tests.rs` first, then `tests/auth/session.rs`. Either test file can lead back to the source. The full module path and the prefix before `src/` or `tests/` must match, so suggestions under `crates/one/` stay in that directory. These are filename hints only. Glimpse does not read Cargo manifests or resolve modules.

In these pickers, use ↑ and ↓ to move, Home and End to reach the first and last result, and Enter to select. Escape returns focus to the previous control. Opening a result checks for unsaved source and note drafts. Canceling the discard prompt or encountering an unreadable file preserves your work and search. Close and reopen Quick Open for a fresh listing.

### Workspace file history

From a workspace file, open **Commands** (⌘K or Ctrl+K) and choose **Previous workspace file** or **Next workspace file**. These reopen files from disk and restore the caret and reading level where possible. **Go Back** and **Go Forward** still move within the current file.

Choose **Workspace file history** in Commands to search other files visited in this folder. The picker starts in history order and shows relative paths to distinguish matching filenames. It searches in memory without scanning the folder. Selecting a visit reopens the file from disk at its saved position where possible and keeps the forward history available. Press Escape to return without switching.

The session keeps up to 32 distinct workspace-relative paths and reading positions in memory. Opening a file outside the history controls after going back replaces the forward history. Canceling a discard prompt or failing to open a file keeps your edits, note draft and history position. Direct opens stay outside this history. Changing workspaces, reloading or quitting clears it. No source text or history is saved by these commands.

### Workspace pins

Open a file from the selected workspace, then choose **Pin current file** in **⌘K** or **Ctrl+K**. A row appears below the file bar. Names include parent folders when needed. Tab to a pin, use ← and → or Home and End to move, and press Enter or Space to open it. Selecting the active pin returns focus to the editor. Choose **Unpin current file** in Commands or use the × beside any pin to remove it without closing the file.

Up to 12 pins keep only workspace-relative paths and reading positions (one-based line, UTF-16 column and reading level). Switching reads the file from disk again and restores the position, bounded by the current text. An explicit search hit takes priority. There is one open buffer. Switching checks unsaved edits and note drafts, and cancellation or an inaccessible, stale or excluded target leaves the current work intact.

Directly opened files cannot be pinned. Existing pins remain available while browsing the same workspace. Pins are session-only by default. Changing workspaces, reloading the window or quitting clears the pin row.

#### Save a workspace snapshot

Select a workspace, then choose **Pins** in the folder browser, **Manage pins** in the pin row or **Manage workspace pins** in Commands. The manager previews current session pins and the available saved pins for this workspace. Selecting a folder alone never loads or restores a snapshot.

- **Save pins** asks before replacing the saved snapshot. Only eligible relative paths and reading positions are saved in plain text in local app data. Filenames can be sensitive. Source text, notes and workspace access are excluded.
- **Restore pins** rechecks the preview before replacing the session row. No files open. The active file, caret, unsaved edits and note drafts stay in place. Select a pin separately to open it with the usual checks.
- **Forget saved pins** asks before clearing the entire saved snapshot, including unavailable paths. Session pins stay intact. Clearing does not securely erase previous bytes.

Missing or excluded files are omitted from the preview. Saving skips unavailable pins and can leave an empty snapshot. If the snapshot changes, review the updated list before trying again. Session changes never update the saved copy automatically. Moving or replacing a workspace can make its previous snapshot unavailable. See [native pin storage](src-tauri/README.md#optional-saved-workspace-pins).

### Read-only reference split

With a workspace file open, press **⌘K** or **Ctrl+K**, choose **Open reference file**, then select a different file in the same workspace. The picker excludes the active path. Eligible UTF-8 text files up to 512 KiB open in a single read-only pane. Choose the command again to replace the reference. Escape cancels the picker.

For JavaScript, TypeScript, Python and Rust, tab to **Reference reading level** in the pane header to choose **Summary**, **Preview** or **Source**. Each new reference opens in Source. Refreshing or following another link in the same file keeps the level and reveals the linked target. The choice is local to the pane and leaves the primary reading level and saved preferences unchanged.

The reference is a disk snapshot. **Refresh** reads it again and rechecks workspace access. A failed refresh clears the old snapshot and lets you retry. **Close** returns focus to the primary source. Switching primary files or workspaces also closes the reference. No reference is watched or persisted. See [native reference scope](src-tauri/README.md#read-only-reference-split).

**F8 → Context → Open in reference** opens a supported JavaScript, TypeScript, Python or Rust import or a verified workspace caller without moving the primary caret or discarding unsaved edits. On narrow windows Context closes to make room for the stacked editors. **Refresh** repeats the target checks. If the target can no longer be verified, reopen Peek or run the caller search again. A primary edit cancels a pending Context lookup. An already loaded reference remains independent.

Drag the divider or tab to it and use ← and →. In a narrow editor area the reference stacks below the primary source, and ↑ and ↓ resize the panes. Hold Shift for smaller steps. Home and End move to the size limits.

The primary editor keeps its unsaved text, undo history, saved revisions and note drafts. With focus in the reference, Find works locally and shortcuts for Save, Undo and Go to Symbol leave the primary source alone. Return focus to the primary editor to use those commands.

### Read-only exploration

Editing starts enabled each time you launch Glimpse. From startup or an open file, press **⌘K** or **Ctrl+K** and choose **Enable read-only mode**. The lock follows every file you open and survives a webview reload in the same app session. To leave it, choose **Enable editing** in Commands or tab to **Read-only** and press Enter.

Locking keeps unsaved edits and undo history. Opening another file or closing still prompts before discarding changes. Source editing, Undo, Redo, Save, Save a Copy and restoring revisions are unavailable while locked. You can search, navigate, fold, preview history, compare with disk, save and export notes, and change preferences. If Glimpse cannot confirm the session mode, source editing stays blocked. Choose a mode again in Commands to retry.

In a narrow editor, **Find** keeps replacement controls collapsed. Choose **Replace** to reveal them, or press **⌥⌘F** on macOS or **Ctrl+H** elsewhere to focus the replacement field directly. Read-only files support search only.

### Review Replace All

In an editable file, press **⌘F** or **Ctrl+F**, or choose **Find in file** in Commands. Enter the search and replacement text, then choose **replace all**. A single visible match changes immediately. Multiple matches or a match inside folded code open **Review replacements** first. Glimpse reveals affected folds so you can inspect the source.

The review shows the total count and up to three **Before** and **After** samples with original line numbers. **Empty** marks empty text. Each sample side shows up to 120 UTF-16 units and flags any truncation. These limits affect only the samples.

**Cancel** starts focused. Press Enter or Escape to cancel, or Tab to **Apply all** and press Enter to confirm. Focus returns to **replace all**. Changing the search or replacement, editing the source, closing Find, entering read-only mode or opening another file dismisses the pending review.

**Apply all** changes the editor in one undoable step. Save separately with **⌘S** or **Ctrl+S** to write the source file. Saving during review writes only edits already in the buffer. If you apply replacements while that save is in progress, they remain unsaved.

### Find in Files

Press **⇧⌘F** on macOS or **Ctrl+Shift+F** elsewhere, or choose **Find in Files** in Commands. Choose a workspace folder if needed. Search covers eligible files on disk throughout that folder, including when the folder browser was last inside a subdirectory. Unsaved edits are outside the search. Use **⌘F** or **Ctrl+F** to search the active editor.

Type one literal query of 1–128 UTF-8 bytes. Spaces count and regular expression characters are literal. Searches start case-sensitive and allow matches inside words. Both options start off each time you open Find in Files.

- **Ignore case** uses Unicode simple case folding. For example, `k` matches `K` and `K`, while `ss` does not match `ß`.
- **Whole word** excludes matches next to a Unicode letter, mark, number, connector punctuation (including `_`), `$`, or a join control (U+200C or U+200D).

Use **Path contains** to restrict results to workspace-relative paths containing a literal, case-sensitive substring such as `src/` or `.rs`. Paths use forward slashes. The text options above never affect this filter. Spaces count, including leading and trailing spaces. Leave the field empty to search all eligible paths. The filter accepts up to 128 UTF-8 bytes of valid Unicode on one line without null characters. Globs, regular expressions and path resolution are unavailable.

Press Enter or choose **Search** to run the query. Editing either field or changing either option clears results without starting a scan. Results show the first qualifying hit per matching line with a plain-text excerpt. If that hit’s spelling on disk exceeds 128 UTF-8 bytes, Glimpse skips the line and marks the results as partial. Line and column numbers start at 1. Columns count UTF-16 units, so a tab counts as one and 🌙 counts as two.

Use ↑ and ↓ to select a result or Page Up and Page Down to move ten at a time. Enter opens the selected hit. Choose **Search** again to refresh the same query. Escape dismisses the dialog. **Partial results** indicates a search limit was reached or the app discarded results that failed validation. The skipped count includes inaccessible entries and files that could not be read as eligible text. See [native search limits](src-tauri/README.md#find-in-files).

A result for the current workspace ID and relative path uses the open buffer and preserves undo and note drafts. Other results use the normal file-opening checks, including when the current file was opened directly. Canceling a switch or encountering a read error keeps your work and the results. The editor checks the exact spelling found on disk at the reported position, even with **Ignore case**. With **Whole word** it also rechecks both neighbors. If the result is stale, review the buffer or search again.

### Find Workspace Symbols

Press **⌘T** on macOS or **Ctrl+T** elsewhere, or choose **Find Workspace Symbols** in Commands. Choose a folder if needed. Enter part of a declared name and press Enter or choose **Search**. The query is literal and limited to one line of 1–128 UTF-8 bytes. By default, names match case-sensitive substrings. Turn on **Exact name** to match the entire declaration name, so `read` skips `readFile`. Combine it with **Ignore case** to include `Read` using Unicode simple case folding. Results keep the original spelling, which must still match exactly when opened. Typing or changing options never starts a scan.

**Path contains** uses the same case-sensitive, literal filter as [Find in Files](#find-in-files). Enter part of a slash-separated workspace-relative path such as `src/` or `.rs`. Spaces count. Leave it empty for all eligible paths. The filter runs before files count toward candidate and content limits.

**Kind** defaults to **All**. Choose **Callable** for functions and methods, **Type** for classes, interfaces, enums, type aliases, structs, traits and unions, or **Other** for remaining declarations. Glimpse applies **Kind** and **Exact name** locally before the 100-result cap. Files with only partial name matches or other kinds still count toward the candidate and byte limits. Changing any filter clears results and discards late replies. Press Enter in the name or path field to search again.

Results show declaration names, kinds, relative paths and one-based lines and UTF-16 columns. Use ↑ and ↓ or Page Up and Page Down, then Enter to select the **full name** in the editor. Escape cancels. As in Find in Files, the current workspace file keeps its open buffer and other files use the normal discard checks. If the exact name no longer matches at that position, the editor reports it. Choose **Search** again to refresh from disk.

Search covers JavaScript and TypeScript (`.js`, `.jsx`, `.mjs`, `.cjs`, `.ts`, `.tsx`, `.mts`, `.cts`), Python (`.py`, `.pyi`) and Rust (`.rs`). It checks on-disk syntax locally, without a persistent index. Comments, strings and references can use candidate slots but only declarations appear in results. **Partial results** indicates skipped entries, paths that failed validation, incomplete parsing or a search limit. Each search examines up to 24 candidate files totaling at most 2 MiB and displays up to 100 declarations. See [native scan limits](src-tauri/README.md#find-workspace-symbols). Use **Go to Symbol** for unsaved declarations in the open file.

### Preview a definition

In JavaScript, TypeScript, Python or [Rust](#rust-source), place the caret on a direct function call and press **Alt+F12** (Option+F12 on macOS). Local definitions take priority and include unsaved edits. The tooltip marks excerpts shortened to seven lines or 480 UTF-16 units. Press **Escape** to dismiss it without moving. Selecting a whole function identifier highlights its related calls. Both features skip ambiguous targets and stubs.

For a file opened through **Folder** or **Quick Open**, **Alt+F12** also checks [supported imported calls](#peek-at-an-imported-definition). With a single caret on the called name, the shortcut reads the imported definition from disk on demand. The tooltip shows its workspace-relative path and starting line, even with Context closed and block summaries off. Unavailable or ambiguous imports show no preview.

Close search and press **F12** on a direct call. A verified local definition opens in the same file. **Shift+F12** moves to the next verified call site in that file, wrapping in source order. **Alt+←** returns to the previous location.

For a supported workspace import, **F12** selects the verified definition in the read-only reference pane. Glimpse uses the import in your current buffer and reads the target from disk. **Close** returns to the original caret with folds and unsaved edits intact. Press **Escape** while the lookup is pending to cancel it. A canceled or unresolved lookup leaves any existing reference in place.

### Go to Symbol and return to a location

In a JavaScript, TypeScript, Python or Rust file, press **⇧⌘P** or **Ctrl+Shift+P**, or choose **Go to Symbol** from Commands. The picker reads the current buffer, including unsaved changes. Search by declaration name, kind or enclosing scope. Exact names come first. Nested entries show their enclosing names where line ranges distinguish them. Use ↑ and ↓, then Enter to focus the declaration line. Escape returns to the previous control. Declarations on the same line share a jump target.

Use **Alt+←** and **Alt+→** (Option on macOS) or **Go Back** and **Go Forward** in Commands to revisit locations after symbol and source jumps. Commands appear when a destination is available. A new jump clears forward history. Editing source or opening another file clears the location history. Context’s own **Back** still returns to the call or reference. Jumping leaves note drafts intact.

Choose **Commands → Browse jump history** when Back or Forward is available in the current file. Search the source excerpts or enter a position such as `L12` or `12:4`. Lines and UTF-16 columns start at one. Each direction lists the nearest location first. Use ↑ and ↓, then Enter to restore the selection and view. Skipping several jumps keeps the intermediate stops available in the opposite direction. Escape cancels. This history stays in memory and works in read-only mode.

## Browse a folder

Choose **Open folder…** at startup or **Folder** in the file bar. **⇧⌘O** on macOS or **Ctrl+Shift+O** elsewhere opens the same browser. Select a folder in the native picker. Glimpse lists one directory at a time and remembers the current location until you quit or choose **Change folder…**.

- Type to filter the listed names. Use ↑ and ↓ to navigate. Enter opens the focused item or the first filter result. Home and End move between the first and last rows.
- Select a breadcrumb to return to an ancestor. **Back** or **Alt+↑** moves up one directory. On a row, → enters a folder and ← goes up. **Refresh** lists the current directory again.
- Escape closes the browser. Browsing leaves your edits in place. Opening a file uses the same discard prompt as **Open…**. Canceling or encountering an error keeps the current editor and undo history.

The browser shows up to 200 visible children per directory. **Partial listing** means the native listing reached a limit. Filtering searches only the returned entries in this directory. Ignore rules and file exclusions can hide entries. See [native folder navigation](src-tauri/README.md#on-demand-workspace-navigation) for limits and exclusions.

### Reading guide

At the workspace root, **Reading guide** suggests up to three files in reading order. For the entry point, the guide checks eligible paths from the root `package.json` in order of preference — **exports**, **main**, then **module**. The suggestion identifies the winning field, for example **From package.json · exports**. A path must match a verified JavaScript or TypeScript file in the scan exactly after normalization. If no field qualifies, the guide uses filename hints. It never guesses extensions, resolves modules or runs scripts. When a short introduction is available, the guide quotes plain text from the named root README. Without a suitable introduction, the guide omits the description. It runs locally without a network request, change history or saved index.

The filter stays focused while the guide loads. Type to hide the guide and filter the directory, or press Tab to reach the guide and Enter to collapse or expand it. It starts collapsed in short windows. Tab to a suggestion and press Enter to open it with the usual access and discard checks. Arrow keys in the filter still move through directory entries. **Refresh** updates both the listing and the root guide. Direct file opens bypass the guide.

The separate [local overview scan](src-tauri/README.md#folder-overview) checks up to 1,024 eligible workspace paths and can read one root README up to 64 KiB. **Partial guide** indicates scan limits or skipped entries. Subfolders still list one directory at a time. If the guide is unavailable, browsing continues.

### Try the Atlas API reading path

1. Open [tests/fixtures/atlas-api](tests/fixtures/atlas-api) as a folder. In **Reading guide**, choose `src/middleware.ts`.
2. In **Preview**, place the caret on `requireAuth`, press **F8** and choose **Peek validateSession**. Activate the imported summary to highlight the first guard in `src/session.ts`. Expand **Behavior** to inspect the property check, numeric check and expiry comparison without leaving `middleware.ts`.
3. In the Peek, choose **Open file** to read the current `src/session.ts` from disk. The caret lands on `validateSession` and Context shows its local explanation. Expand **Behavior** and follow the missing `expiresAt` explanation.
4. Choose **Peek readCache**. A missing entry returns `null`. Expand **Trade-offs** and activate the warning to highlight the `JSON.parse` call that can throw on malformed input. The caret stays in `session.ts`.

## Reading controls

Choose **Reading** on the startup screen or in the file bar. **Default level** applies the next time you open a supported file. **Text size** updates the editor immediately from 12 to 24 px. Changes save automatically. Choose **Done** to close the popover.

With a folder selected, **Reading → Workspace level** sets the opening level for that folder’s supported files. Choose **Inherit global** to clear the override. This local preference stays separate from profiles and the global **Reset**. Direct opens always use the global default. Changing either level leaves the current buffer and folds intact. Saved positions from pins and file history take priority, and search results still reveal their matches.

The first workspace open waits for the folder preference. If it can’t be loaded, the global default applies. A failed save keeps the last confirmed choice. Use **Reload level** to review the latest value before changing it again.

Press **⌘F** or **Ctrl+F** inside Reading to search settings. Try “line height”, “Python tabs”, “presets” or “theme”. **Enter** focuses the first match. Matching tab widths appear directly. Searching leaves preferences unchanged and hides Reset. **Escape** clears the query first, then closes Reading. Closing also clears the search.

Display preferences update the open editor immediately and keep your current reading level, edits and undo history.

- **Preview lines** sets the maximum number of representative body lines shown at level 3, from 1 to 5. The default is 3. Signatures and closing boundaries stay separate. Changing the count immediately updates each pane in Preview. Other reading levels stay unchanged.
- **Font family** uses the system monospace stack by default. Choose Menlo, Monaco or Courier to prefer a local font. Unavailable fonts fall back to another local monospace face. Glimpse downloads no fonts.
- **Line spacing** sets line height to Compact (1.4× text size), Standard (1.65×) or Relaxed (1.9×).
- **Ligatures** lets the selected font combine supported character sequences without changing source text.
- **Line numbers** shows absolute numbers, relative distances from the caret or no numbers. Relative mode keeps the current line’s absolute number.
- **Whitespace** marks trailing spaces and tabs, all spaces and tabs, or neither.
- **Cursor appearance** in Reading changes the caret immediately without changing source, selection or undo history. Choose **Standard**, **Wide** or **Underline**, or search for “caret”. Named and portable profiles retain the choice. **Standard** and **Reset** omit `display.cursorStyle`.
- **Reading width** defaults to **Full width**. Choose **80**, **100** or **120 columns** to center the code in each primary and reference pane. The width allows roughly that many monospace characters plus gutters and shrinks to fit narrower panes. Long lines scroll horizontally unless **Wrap long lines** is on. Changing width preserves source, folds and reading level. Named and portable profiles retain the choice. **Full width** and **Reset** omit `display.readingWidth`.
- **Wrap long lines** fits code to the available width without adding line breaks. In Commands, **Toggle word wrap** shows the current state and changes this saved preference for both source panes. On Windows and Linux, press **Alt+Z** with either editor focused. On macOS, use **⌘K** and search for **wrap** so Option+Z remains available for text entry.
- **Highlight active line** shades the line containing the caret.
- **Tab widths** sets visual tab stops every 2, 4 or 8 columns. The default is 4. JavaScript (including JSX), TypeScript (including TSX), Python (including stubs) and Rust can each override it. Other files use the default. Choose **Inherit** to follow the default again, or **Reset tab widths** to clear all overrides and restore 4 columns without changing other Reading preferences. Tabs in the main editor, reference pane and isolated block use the file’s language. Changing widths never reindents source or converts tabs to spaces.
- **Block treatment** updates both source and reference panes immediately for JavaScript, TypeScript, Python and Rust. **Minimal** uses quiet separators, **Document** leaves code unadorned, **Bordered** outlines functions and **Indent guides** shows indentation depth. Large files can skip decorations, and incomplete syntax can suppress function boundaries. Switching treatments preserves source text and undo history.
- **Focus dimming** softens code outside the function or method containing the caret in JavaScript, TypeScript, Python and Rust. Rust keeps attached attributes visible and skips closures. Choose **Subtle** or **Medium**, even with summaries off or in read-only mode. Selections, search and controls stay clear. Use **⌘K** or **Ctrl+K** → **Toggle focus dimming** to switch it off and back on at the last strength used this session (initially Subtle). The default **Off** omits `focusDimming` from saved preferences.
- **Symbol breadcrumbs** shows the names enclosing the primary caret beside the filename in JavaScript, TypeScript, Python and Rust. Select a name or tab to it and press Enter to jump to its declaration line. Within the trail, use ← and → to move between names or Home and End to reach either end. Escape returns focus to the editor without jumping. **Alt+←** returns to your previous location. The trail follows unsaved edits and hides in level 1 Outline or when the parser cannot verify a scope. Large files may have no trail. Reading settings and named and portable profiles store `symbolBreadcrumbs: true` only when enabled. Older settings and **Reset** leave it off.
- **File summaries** shows a sentence above each eligible function or method in the primary JavaScript, TypeScript, Python or Rust buffer, including in read-only mode. In the code view, focus a sentence and use ↑ or ↓ to move between summaries. Click or press Enter to jump to its declaration and open Context. When the tooltip offers **Shift+Enter** or **Shift+click**, use either to reveal the full implementation and focus the editor without opening Context. This keeps the reading level and unrelated folds in place, even for summaries marked with a trade-off. **Alt+Left** (**Go Back**) restores your previous selection. Summaries use the same bounded local analysis as **Browse block summaries** and skip shared declaration lines.
- **Block summaries** enables the saved summary placement. Summaries use the current syntax, including folded code and unsaved edits. Summary text stays local.
- **Explanation size** adjusts F8 summaries, insights, imported explanations and branch descriptions from 12 to 20 px. Code, source excerpts, inline widgets and controls keep their own sizes. Older profiles and **Reset** use 13 px. Settings and named or portable profiles omit `explanationSize` at that default.
- **Context side** places F8 Evidence and Diagram on the **Right** (default) or **Left** of the code in wide windows. Narrow windows always stack Context below the source. Named and portable profiles store `contextSide` only for `"left"`. Older profiles and Reset use Right.
- **Evidence rows** sets how many source evidence rows F8 initially shows. Choose **On demand**, 3, 5 or 10 independently of **Preview lines**. Older settings, older profiles and **Reset** use 5. Reading settings and named and portable profiles omit `evidenceRows` at that default. **On demand** stores the number `0`.
- **Trade-off hints** adds a small △ to active-block and file summaries with verified local trade-off evidence. Hover or use a screen reader for the first trade-off and its line. In the code view, activate the marked sentence to open Context with **Trade-offs** expanded for that block. Moving to another declaration or editing the source clears the automatic expansion. **F8** opens Context as usual. Turning hints off leaves the evidence available. Reading settings and named and portable profiles store only `tradeoffHints: false`. Older profiles and **Reset** enable hints.
- **Summary placement** defaults to **Bottom line**. This reserves a line below the code even when a summary is unavailable. Narrow windows hide that line while Notes is open. Choose **Inline** to show a sentence above the active declaration, or **Entire file** to show all eligible summaries in the primary editor and level 1 Outline. Summaries stay separate from source and never appear in the reference pane.

Use **Show file summaries** or **Hide file summaries** in Commands, or **File summaries · This session** in Reading, to override the saved choice across files without saving. Hiding **Entire file** leaves no active summary. The override ends on reload, a change to **Block summaries** or **Summary placement**, **Reset**, or applying a profile. Other preference edits leave it in place.

Press **F8** to open Context even with summaries off. The full sentence there links to its supporting line.

Settings, named profiles and portable profiles keep `summaryPlacement: "inline"` or `"file"` even when `blockSummaries: false`. Older settings and profiles use the bottom line. Choosing **Bottom line** omits the placement field. **Reset** enables summaries and restores the bottom line.

**Reading → Local completions** is off by default. Enable it in Reading, then type part of a name in editable JavaScript, TypeScript, Python or Rust source. Press **Ctrl+Space** or choose **Show file completions** in Commands. Use ↑ and ↓ to select a file symbol, **Enter** to accept or **Escape** to cancel. **Tab** keeps its indentation behavior. Typing alone never opens the list.

Suggestions come from named declarations in the current buffer’s outline, including unsaved edits. A name can appear even when it is out of scope. Glimpse does no type checking, disk lookup or network request for completions. The list shows up to 100 distinct names matching the case of your prefix. Files over 128,000 UTF-16 units, incomplete syntax or parser limits can leave the list empty. Plain text, Outline, read-only source and reference panes stay excluded. Reading settings and named and portable profiles store `localCompletions: true` only when enabled. Older profiles and **Reset** leave it off.

**Reading → Auto-close pairs** is off by default. Enable it to pair typed brackets and supported quotes in the primary JavaScript, TypeScript, Python or Rust editor. Type the matching closer to move past it, or press Backspace between a fresh pair to remove both characters. An opener can wrap selected text. For a folded selection the first keystroke reveals the code for review. Rust leaves apostrophes alone for lifetimes and labels.

Pairing uses CodeMirror’s local `closeBrackets` extension from [@codemirror/autocomplete](https://www.npmjs.com/package/@codemirror/autocomplete) 6.20.4 (MIT). It offers no suggestions, runs no code and contacts no completion service. Plain text, Find fields and read-only views keep their existing behavior. Reading settings, named profiles and portable profiles store `smartPairs: true` only when enabled. Older profiles and **Reset** turn it off.

**Reset** restores Preview, System at 14 px, Standard spacing, ligatures off, absolute line numbers and active-line highlighting. Glimpse saves `fontFamily`, `lineSpacing` and `ligatures` only when each differs from its default. Wrapping and whitespace marks default to off. Existing two-field settings still work. Glimpse stores the complete `display` object only when a display preference differs from its default.

If settings arrive after a file opens, its current level and edits stay in place. Missing or unreadable preferences use the defaults. If saving fails, the changes still work for this session. Reopen Reading and choose **Retry save** to try again. See [local settings storage](src-tauri/README.md#reader-preferences).

In JavaScript, TypeScript, Python or Rust, use the reading controls to change the current view. With the default keys, press **F6** in the editor to focus the controls, then press **1** through **4**. With the reading controls focused, use **J** or **K** to move between blocks and **Space** to toggle the current fold. Escape returns to editing. Letters and numbers typed in the editor remain ordinary text.

Expand **Reading → Reading keys** to customize the seven F6 actions. Assign a distinct lowercase letter (a–z) or digit (0–9) to each action. You can swap keys before choosing **Apply keys**. Closing Reading discards unapplied edits. **Reset keys** restores the default layout immediately. F6, Escape, the arrows and Space stay fixed. Command hints and shortcut searches follow the applied layout.

Saved settings and named and portable profiles include the complete `readingKeys` layout only when customized. Older settings and profiles use the defaults.

| Level | View |
| --- | --- |
| 1 · Outline | Browse symbols and line ranges. Choose one to open its source. |
| 2 · Summary | Read signatures with folded bodies. |
| 3 · Preview | Read selected lines with gaps marked. |
| 4 · Source | Show full code. |

With **File summaries** on, level 1 **Outline** shows a sentence below each eligible symbol. Hover over a shortened sentence to read it in full. Screen readers can access the full description on the symbol button. A small △ marks local trade-off evidence when **Trade-off hints** is on. Use ↑ or ↓ to move through the list, then press Enter or click a row to open its declaration in **Source**. Turning off **File summaries** keeps your reading position.

In larger files, **Preview** can finish folding functions as parsing continues. If you expand a fold while the file is opening, that code stays visible while Preview folds the remaining functions.

The **Outline** button in the file bar toggles a separate sidebar. It starts closed. Select a symbol to focus its declaration. On narrow windows the sidebar closes after a jump.

### Reading profiles

Open **Reading → Profiles** at startup or while editing. Enter a name and choose **Save current** to capture your Reading preferences, including the context size limit. Up to 12 profiles are stored locally. Names are plain text, case-sensitive and unique after trimming. Use 1–40 Unicode characters without control characters. Profiles exclude themes, file paths and source text.

Reading settings, named profiles and portable profiles store the count as `previewLines` only when it differs from 3. Older settings and profiles use 3. **Reset** restores that count. Both saved and imported profile previews show the count and the block treatment. Settings and profiles omit `blockTreatment` at **Minimal**, the default for older files and **Reset**.

Saved and imported profile previews show the default tab width and each explicit language override. Profiles and preferences store these in the optional `display.tabWidths` map. A language set explicitly to 4 stays at 4 even if the default changes. Empty maps are omitted. Older profiles use 4 columns throughout.

Select a saved profile and choose **Apply** to save its preferences as your current settings. Display changes take effect immediately. The default level takes effect on the next file open. Your current level, edits and undo history stay intact.

**Replace** updates the selected profile from your current settings. **Delete** removes it. Both require confirmation and leave active settings alone. If a profile write fails, choose **Reload profiles**, review the list and retry explicitly.

#### Import or export one profile

In **Reading → Profiles**, select a saved profile and choose **Export selected**. Pick a new `.json` filename in the native Save dialog. Existing files are never replaced. The file contains one saved name and its Reading settings in plain text. Check the name before sharing. Unsaved profile names, current source, themes and other profiles stay out of the export.

Choose **Import profile** to preview a [version 1 reading profile](src-tauri/README.md#portable-reading-profile) (UTF-8 JSON, up to 4 KiB). Review the settings, edit **Import as** if the name is taken, then choose **Add as new** to save a separate copy. Cancel or press Escape to discard the preview. **Apply** is a separate step.

At 12 profiles, delete one before importing. If the list changes during an import, **Reload profiles** keeps your preview and proposed name. Review any conflicts before trying again.

### Rust source

Open a `.rs` file directly, through **Folder** or with **Quick Open**. Use **Outline** or **Go to Symbol** (⇧⌘P or Ctrl+Shift+P) to jump to declarations in the current buffer, including unsaved changes. Press **F6** to switch reading levels, move between blocks with **J** and **K** by default, or toggle a fold with **Space**. These controls also work in read-only mode.

**Summary** folds function bodies and supported data declarations. **Preview** shows selected lines from longer bodies. **Source** reveals the full text. Use **Find Workspace Symbols** (⌘T or Ctrl+T) to search saved Rust declarations across a folder. A match inside a raw identifier selects the entire name, including `r#`.

Press **F8** in a Rust function or `impl` method with a complete body. Context follows the current buffer, including unsaved edits and folded lines. Select the signature, a summary, an insight or an evidence row to jump to its source. Evidence can include direct calls, early-return guards, explicit returns and `.await`. **Diagram** links direct calls to their call sites and offers [Flow](#trace-early-exits) for supported early returns and tail `match` expressions.

**Preview context** includes the declaration’s attributes and full body. Attached Rust doc comments and [same-file definitions](#preview-local-context) are optional and start unchecked. The signature jumps to the declaration line even when attributes start earlier.

For direct calls between top-level free functions in the same Rust file, **Definition** jumps to a unique declaration and **Callers in this file** lists up to 12 distinct call lines. In **Diagram → Relationships**, select a call for its definition or choose an incoming caller below the diagram. **Back** returns to the previous location. These links use the live buffer, including folded code and unsaved edits. [F12, Alt+F12 and Shift+F12](#preview-a-definition) also work in read-only mode.

Same-file Rust links require a bare call such as `tax(net)`. Methods, qualified paths such as `self::tax(net)`, indirect calls, shadowed names and ambiguous declarations are excluded. Imports, attributes, macros, incomplete syntax or analysis limits can prevent linking even when a call appears in evidence. For a saved public function, [Find workspace callers](#find-workspace-callers) checks a limited set of sibling files.

Syntax highlighting and reading use [@codemirror/lang-rust 6.0.2](https://github.com/codemirror/lang-rust) and [@lezer/rust 1.0.3](https://www.npmjs.com/package/@lezer/rust/v/1.0.3), both MIT-licensed. Reading a file does not compile or run it.

### Python source and stubs

Open a Python source file (`.py`) or type stub (`.pyi`) to use syntax highlighting, all four reading levels and folding. **Outline** and **Go to Symbol** list classes, functions and methods. Search by a qualified name such as `Reader.load` to find a method in its class. With default keys, use **F6** then **J** or **K** to move between declarations. Navigation and folding also work in read-only mode.

Python reading uses [CodeMirror’s Python language package](https://github.com/codemirror/lang-python) and the [Lezer Python parser](https://www.npmjs.com/package/@lezer/python) locally. It does not run the file or require a Python interpreter. Level 2 folds bodies to show signatures.

Press **F8** inside a Python function or method to inspect its signature, docstring and source evidence such as calls, guards, returns, raises and awaits. Simple returns and calls can also show a one-line summary in the [chosen placement](#reading-controls). Select it to open Context, then select the full sentence to jump to its evidence. A stub declaration with an ellipsis shows its signature and source without inferring an implementation.

For consecutive awaits of verified local async helpers, the summary links to the first await. Open **Trade-offs** to jump to the second and see why the wait times can add up. Glimpse does not infer whether these calls can safely run together.

In a `.py` file, **Definition** follows a direct call to a unique, undecorated top-level function. **Callers in this file** links back to verified call sites. Both use the current buffer, including folded code and unsaved edits. No folder or disk search is required. In **Diagram**, select a call node for **Definition** or follow an incoming call below the relationships. A target without a diagram opens in Evidence. **Back** returns to the originating line. Shadowed names, attribute calls, ambiguous targets and type stubs do not get local definition links.

**Preview context** includes the function’s decorators and docstring in the selected source. Selecting the signature jumps to the declaration itself. **Diagram** links direct calls to their locations and shows [early exits](#trace-early-exits) for supported Python source. Workspace Python source also supports [Peek for sibling imports](#peek-at-an-imported-definition). For saved functions, [Find workspace callers](#find-workspace-callers) can check direct calls in sibling Python files.

## Appearance

Choose **Reading → Appearance** at startup or in the file bar. The studio previews changes on sample code at startup and on your current file while editing. Choose **Dark** for Midnight, **Light** for Porcelain or **System** to follow your device. Each palette keeps its own overrides. In System mode you edit the currently active palette. To customize both, switch between Dark and Light, then choose System again before applying.

Choose a **Palette starting point** beside the color search field. Dark offers graphite greys in **Graphite** and deeper blues in **Ink Blue**. Light offers **Warm Paper** and cool **Silver Mist**. Choose **Midnight** or **Porcelain** to restore the active palette’s default colors. Each choice replaces just that palette’s draft colors in one undo step. It keeps both palettes’ font styles, the other colors and the selected mode. **Compare** checks the preview against your applied appearance. Only **Apply** saves the colors. Editing a color makes the selection **Custom**.

After making a change, choose **Compare** to see the currently applied appearance on the same code. Press Space or Enter on the button again to **Show draft**. While comparing, the palette is read-only and Apply is disabled. Switching views leaves draft undo and redo intact. Closing the studio ends comparison.

Search by color name or group (**Surface**, **Code**, **Context**, **Diagram**). Select a swatch for the native picker or enter a six-digit hex color such as `#9CC5FE`. **Default** identifies a row with no overrides. **Reset** restores that row’s default color and font style in one undoable step. Expand **Low contrast** to inspect affected pairs and ratios. These checks cover common text and diagram combinations. They cannot guarantee readability in every state. The controls keep their built-in colors during preview.

Under **Context**, **Explanation** colors linked summaries and behavior in F8. **Strength** and **Trade-off** color the linked sentences in their respective disclosures. Line numbers keep the Accent color. All three follow **Text** until overridden separately for each palette. These color-only overrides travel with Glimpse themes. Open F8 before Appearance on a wide window to compare them on the current block.

Under **Code**, toggle **B** for bold or **I** for italic on any of the thirteen token categories. Combine both or turn both off. All categories start at normal weight, and only comments start italic. Search for a category or enter a phrase such as `bold keyword`. Tab to a toggle and press Space or Enter to change it. The preview updates immediately without replacing your open editor.

**Classes** (`class`) follows Type and **Parameters** (`parameter`) follows Variable for both color and font style. **Punctuation** (`punctuation`) follows the Text color with normal weight and upright text. Each palette resolves color and style separately, so changing just a color keeps the inherited style. Reset restores both defaults. Older personalized themes inherit these values automatically.

Highlighting uses local syntax. A class declaration and a type reference can have different colors, as can a parameter declaration and a later use of its name. Language grammars differ in which declarations and punctuation they identify. Complex patterns and incomplete code can keep their general highlighting. Glimpse does no type checking or name resolution for these colors.

The optional `darkStyles` and `lightStyles` maps in `appearance.json` use the Code color keys. Each entry requires both boolean fields, for example `"comment": { "bold": true, "italic": false }`. Existing color-only settings use the built-in font styles.

**Undo** and **Redo** affect the draft only. Use ⌘Z and ⇧⌘Z on macOS or Ctrl+Z and Ctrl+Shift+Z elsewhere. **Cancel** or Escape restores the saved appearance. **Apply** saves both palettes and the mode independently of reading level and text size. Correct invalid values in either palette before applying. If a save fails, the draft stays available for retry or cancellation. A missing or unreadable file falls back to Midnight. See [appearance storage](src-tauri/README.md#appearance).

### Portable themes

In the desktop Appearance Studio, choose **Import theme** to preview a Glimpse `.json` file. The import replaces the draft in one undoable step. **Undo** brings back your previous draft, **Cancel** restores the saved appearance, and only **Apply** saves the preview as your appearance.

**Export theme** opens the native Save dialog for the current draft, including unapplied edits. Choose a new `.json` filename. Existing files are never overwritten. Correct invalid colors in both palettes before exporting. Canceling either file dialog leaves the draft intact.

[Theme files](src-tauri/README.md#portable-glimpse-themes) contain strict UTF-8 JSON up to 16 KiB, including whitespace. The format is `{"version":1,"appearance":{"mode":"dark","dark":{},"light":{}}}` with optional `darkStyles` and `lightStyles` inside `appearance`. Unknown or duplicate fields are rejected. Source text, file paths and Reading settings stay out of the theme.

### Import a VS Code theme

In **Appearance**, choose Dark, Light or System, then **Import VS Code theme** beside the palette name. Select one UTF-8 `.json` file up to 256 KiB. Use strict JSON with unique keys and no comments or trailing commas. Glimpse reads only the selected file. It never follows `include` or runs extensions.

The preview merges supported workbench colors and common TextMate `tokenColors` rules into the displayed palette, including `entity.name.type.class`, `variable.parameter` and `punctuation`. System uses the current light or dark palette. Colors must be `#RRGGBB`. Token rules can set `foreground` and bold or italic `fontStyle`. An empty style clears both. The preview reports how many entries were skipped, including unsupported colors, semantic token entries, includes and partially supported rules. A partial rule can still contribute its supported settings.

Other draft edits, diagram colors, the other palette and the selected mode stay intact. **Undo** reverses the import in one step. **Apply** saves the draft. Canceling the file picker leaves the draft unchanged.

## Local notes

Place the caret on a nonblank line and choose **Notes** in the file bar or press **F9**. Press F9 again to focus the panel. **New** captures that line. Choose Note, Question or Bookmark and enter text. Bookmarks can have an empty label. Use **Save note**, ⌘/Ctrl+Enter or ⌘/Ctrl+S in the form. Outside the form, ⌘/Ctrl+S saves the source file. A file can have 200 entries and each body can contain 4,000 Unicode code points.

- **Commands → Go to Bookmark** loads only the current file’s saved bookmarks into a searchable picker. Search by label, symbol or saved excerpt. Unlabeled bookmarks use the symbol or excerpt. **Saved L** shows the original line. Enter or click checks the anchor against the live buffer, including unsaved edits. An unresolved bookmark stays in the picker without moving the caret. Escape cancels and Alt+Left returns after a jump. This works in read-only mode and keeps Notes drafts intact.
- With saved notes and a named symbol at the caret, switch **All** to **Current symbol** to filter by the symbol recorded when each note was saved. The filter follows the caret and combines with search. Leaving a valid symbol restores **All**. Clear search and choose **All** to find unresolved entries, including those saved before a rename.
- Search by body, kind, symbol or saved excerpt. **Jump** checks the current buffer, including unsaved edits. Larger files and long lists resolve on demand. **Saved L** identifies the original line before verification.
- **Unresolved** means the saved evidence no longer gives a confident match. Changed, ambiguous, malformed or oversized source can prevent a match. The original excerpt stays visible. Place the caret at the intended location, choose **Edit → Move to caret** and save. **Remove** requires confirmation.
- Escape in Notes returns to the editor. Closing the panel or switching to Context or Outline retains the draft for this open file. A dot on Notes indicates a draft or pending save. Switching files or quitting prompts before discarding a draft. Canceling the picker keeps it.
- If saving fails, the draft stays available. Choose **Reload notes** after a revision conflict. If the same entry changed or disappeared, **Save as new** keeps the draft separate. The app blocks file switches while a note save is pending.

Python notes in `.py` and `.pyi` files use the enclosing symbol path when available. This lets **Jump** distinguish identical lines in different methods after code moves. New Python anchors use mode 5 (fingerprint prefix `15`). Earlier mode 0 line anchors remain readable and keep their original fingerprints until you explicitly relocate them.

Rust notes use the enclosing function or method when available. For example, `Device.read` and `<Device as Reader>.read` distinguish methods with the same name. **Jump** follows unchanged lines when a declaration moves. Ambiguous matches and unsupported impl forms stay unresolved. New anchors use fingerprint prefix `16`. Earlier line anchors remain readable.

Notes are stored independently of source and history. The local app data contains plaintext note bodies, symbols and single-line source excerpts of up to 240 Unicode code points, including excerpts captured from unsaved code. Saving a note does not insert or save source. Notes follow the file path across restarts. Renaming a file starts a separate collection. See [native notes storage](src-tauri/README.md#anchored-notes).

### Export saved notes

In **F9 → Notes**, choose **Export Markdown** and select a new `.md` file. The button appears once this file has saved notes. Export includes every saved entry, even when search or the symbol filter hides some. It includes the original line numbers, symbols and saved source excerpts, which may contain private code. For a note being edited, only the last saved version is included. Drafts stay in the editor.

Canceling leaves notes and drafts intact. Existing files are never replaced. If notes changed elsewhere, choose **Reload notes**, review the saved entries and retry. The app adds no source path and performs no upload. Check whether the destination folder syncs elsewhere. See the [native export contract](src-tauri/README.md#export-saved-notes-as-markdown).

## Block context

Place the caret in a JavaScript, TypeScript, Python or Rust function or method and choose **Context** in the file bar or press **F8**. The panel follows the caret. The heading shows the symbol name and line range. Activate the name to reveal the declaration in the editor. Use the chevron (**Show signature**) or focus it and press Enter or Space to inspect the signature in place. Escape on the open chevron collapses it. The panel also shows attached documentation when available and local syntax such as calls, guards, returns, throws, awaits and imports. These are source observations. They do not establish what runs at runtime. **Partial context** means some details may be missing.

Use **Previous block** and **Next block** (the up and down chevrons in Context) to skim declarations in the editor’s block order. Press Enter or Space repeatedly to keep stepping. The controls stop at the ends of the file and work in read-only mode. A declaration without block evidence shows the empty state. Escape closes Context and returns focus to the current position. Restore an enlarged diagram before stepping.

**Local parser evidence** appears below the heading when the current buffer supports a summary or observations. It follows unsaved edits and uses no external service. **Partial** flags incomplete block evidence or supporting source ranges. When a summary has four or more additional behavior links, **Behavior** shows their count. Click it or press Enter or Space to expand the list, then Tab to a link and press Enter to reveal its source. Shorter lists stay visible. Expand **Strengths** or **Trade-offs** to inspect additional observations.

For complete JavaScript and TypeScript functions with supported early returns and a final comparison, **F8** links simple checks such as `!("expiresAt" in session)` and `typeof expiry !== "number"` to their source. In the reader fixture’s `validateSession`, expand **Behavior** and press Enter on the missing `expiresAt` explanation to reveal line 9 or the numeric check to reveal line 11. The last behavior row links to `expiry > now`. Changing `>` to `>=` updates the summary, comparison and **Flow** before saving.

For a verified global `Promise.allSettled([first(), second()])` in JavaScript or TypeScript, **F8** explains how the result records each fulfillment or rejection. **Strengths** and **Trade-offs** in F8 and **Browse block summaries** link to the call. You can inspect failures alongside successes, but even after a rejection the result waits for the slowest input to settle. With `Promise.all`, an input rejection rejects the combined promise. If a call throws synchronously while building the array, neither method receives that array. These observations make no assumption about parallel execution or success.

In a complete async function, Glimpse recognizes a direct JavaScript or TypeScript `for…of` loop or a Python or Rust `for` loop whose body only awaits a simple call on the loop variable, such as `await work(item)` or Rust’s `work(item).await;`. The loop waits before advancing, so those awaits don’t overlap. Wait times can add up. In **F8** and **Browse block summaries**, **Strengths** and **Trade-offs** link to the `await` line, even when Rust’s `.await` is on a separate line. The parser makes no prediction about iteration count or whether parallel calls would be safe.

Tab to a local sentence or hover over it to preview its numbered source line below the group. The excerpt stays within the verified block and leaves the caret and folds in place. Move away or press Escape to dismiss it. Click the sentence or press Enter or Space to jump to the line, even inside a fold. Partial blocks and imported insights omit this preview.

Hover over a linked claim or source evidence button, or focus it with the keyboard, to highlight its cited line in the primary editor. **Definition** highlights the declaration. In the side panel, focus or hover over Walkthrough to follow its current step. Flow highlights conditions, exits and the fallback. Relationships, Call path and Callers highlight individual call sites and declarations in the current file. Enlarged diagrams leave highlighting off. This keeps the caret, selection, folds and scroll position in place. If the line is folded or off screen, activate the link to reveal it. Moving away or closing Context clears the highlight.

The evidence list follows source order and shows five rows by default. Choose **Reading → Evidence rows** to change the count. With **On demand**, choose **Show source evidence (count)** to reveal all rows and focus the first link. Tab past the last link to **Hide source evidence**. Blocks without evidence have no disclosure. For numeric counts, choose **Show N more** to reveal the remaining rows and focus the first one. Tab through line and definition links to **Show fewer**. Changing blocks, editing the source or switching files collapses the list.

Choose **Start block walkthrough** in Commands to open Context at the first step with **Next step** focused. This works even with block summaries off. Repeat the command to restart, or open **Walkthrough** just below the declaration and explanation in **F8**. Walkthrough groups local observations by line in source order. This order does not predict which lines run. Complete blocks with at least two supported lines show up to 12 steps. Imports are excluded.

**Isolate block** and **Preview context** follow Walkthrough, ahead of documentation, changes since the last save, callers, imports and source evidence.

In JavaScript, TypeScript, Python and Rust, **For loop** and **While loop** steps show the loop header’s source line. Rust also shows **Loop** for a `loop` header. **Show source** jumps to that line. A loop appears once in source order, regardless of how many times it might run.

Use **Previous step**, **Next step**, the arrow keys, Home or End to browse without moving the editor caret or opening folds. **Show source** jumps to the current line. Escape collapses the walkthrough. Editing the source or selecting another block clears the current step.

Turn on **Reading → Local explanations only** to hide **Review AI access** across files until you turn it off or reload the app. Local summaries and evidence remain available. This session choice stays out of saved settings and profiles. Toggling it makes no access checks and changes no permissions or consent.

For a complete block in a file opened from the current workspace, choose **Review AI access** to check local eligibility. The local access check receives only the workspace ID, active file path and workspace-relative path. It verifies workspace access, file identity and exclusions.

For a clean buffer, the review shares a disk check with recovery. **Disk matches save** means the file matched the last opened or saved copy when checked. Returning to the window refreshes the comparison. **Disk unverified** means there is no current result. Unsaved edits remain available for local review. None of these labels grants permission to share code.

For a manual explanation, expand **Review source → Preview AI prompt**. Review the exact code, confirm you have permission to share it and choose **Copy prompt**. This puts source text on your system clipboard. Glimpse does not contact a provider. If you choose to share the prompt with an external tool, its privacy and billing rules apply. Paste one JSON object, either plain or inside a single Markdown code block labeled `json`, into Glimpse and choose **Check response**, or press **⌘Enter** on macOS or **Ctrl+Enter** elsewhere. Follow the line links to check the claims yourself. A matching citation does not guarantee a correct explanation. Changing the source invalidates the prompt. This option stays hidden when the workspace check fails or the selection triggers a sensitive text warning.

For direct explanations, open **OpenCode Go · Connect or review**. Follow the [connection and sharing steps](../../docs/PROVIDERS.md#connect-opencode-go). The automatic access table describes background access only. No automatic requests are enabled. ChatGPT, Claude and OpenCode ACP have no direct connection here.

Expand **Review source** to see the exact block measured locally, including folded lines and unsaved edits. The review shows file line numbers and the file’s saved state. It normalizes line endings to LF for display and the UTF-8 byte count. The source is unredacted. Local checks flag up to ten possible private key headers or quoted credentials by line and category. They can miss sensitive text.

Expand the list of excluded same-file ranges to see each supporting range’s kind and source line. Press Enter on a range to jump to it in the editor. The supporting text stays outside the reviewed block and the local access check. After an edit, reopen the review for updated line numbers.

Opening **Review AI access** is separate from **Preview context**. Opening the review does not copy or send source, contact a provider, check account credentials or quotas, or change permissions. Dismissing the review, editing the source or changing blocks, files or workspaces clears it.

For JavaScript, TypeScript, Python and Rust, **Callers in this file** lists direct call sites the parser can resolve to this declaration. Select a caller to reveal the call, then choose **Back** to return to the declaration. Larger lists start collapsed. Use [Find workspace callers](#find-workspace-callers) to check supported imports in other files.

- Select the signature or an evidence row to reveal its source line. **Definition** appears only for an unambiguous target in the same file.
- Press **F8** again from the editor to focus the panel. **Back** returns from a definition to the call site, or from an import outside the block to the original block. Editing or closing the panel clears these return points.
- Use Tab to move between buttons and Enter or Space to activate them. With focus in the panel, press Escape to close it and return to the editor.

From the primary editor, press **Cmd/Ctrl+K** and choose **Open block diagram** to go straight to the current block’s diagram. The command appears when the block has a diagram to show, including in read-only mode and with summaries off.

Choose **Expand diagram** in the Context header to fill the workspace. **Restore diagram size** or Escape returns to the previous panel size and keeps the selected diagram, node and traced route. Further presses of Escape dismiss open node details and then close Context. Jumping to source also restores the split.

In **F8**, choose **Diagram** to see direct calls and imports grouped by relationship. Select a node with the mouse or arrow keys and press Enter or Space to inspect its locations. **Source** jumps to the occurrence. **Definition** is available for resolved local targets. Choose **Evidence** to return to the list. The diagram describes references, without assuming execution order.

Context and Outline share the available space. Opening either closes the other. The panel starts closed, uses the editor’s local parser and makes no model requests.

Drag the Context divider or tab to **Resize Context** and use ← or →. The divider follows the arrow, so → widens a left panel and ← widens a right panel. In narrow windows Context sits below the editor and ↑ or ↓ moves the divider. Hold Shift for smaller steps. Home and End move to the limits. Double-click the divider or press Enter to reset. Evidence and Diagram share the size until Context closes.

### Isolate a block

Choose **F8 → Isolate block** in the evidence view to read just the current function or method. The read-only view uses the live buffer, including unsaved changes and folded lines. The title shows the filename, block name and original line span. If the exact range cannot be verified, the dialog reports that the block is unavailable.

Use **⌘F** or **Ctrl+F** to search within the block. **Escape** closes Find first. Press **Escape** again or choose **Close** to return to Context without moving the original caret or changing folds. Press **Enter** in the isolated code to reveal that line in the original editor. This also works in read-only mode. Changing the source or active block dismisses isolation.

### Since last save

With unsaved JavaScript, TypeScript, Python or Rust edits, choose **F8 → Since last save** to compare the active block’s source evidence with the version opened or last saved successfully. This local comparison runs only when expanded. It uses the editor’s saved text, so external changes on disk are outside this view.

**Strengths and trade-offs** appears only when local observations change. The count includes observations unique to either version. **Saved** rows show the earlier evidence for reference. Activate a **Current** row to jump to its line and use **Go Back** to return. A trade-off disappearing from the analysis does not establish that the issue was fixed.

**Added · Current** links to lines in the live editor. **Removed · Saved** shows line numbers from the saved version for reference only. Each group shows up to six rows and reports any omissions. Evidence is matched by kind and label, including repeated occurrences. Moving a line alone does not count as a change. Edits outside the tracked evidence may leave both groups empty.

When both versions have verified local summaries and the sentences differ, **Saved** shows the earlier sentence and its original line. Activate **Current** to jump to the cited line in the editor. This comparison can appear even when the raw evidence lists are empty, such as when a Rust function’s final expression changes. Moving an unchanged sentence to another line does not produce a comparison.

If a block cannot be matched reliably or the parser cannot verify both versions, the comparison reports that it is unavailable. Editing, switching blocks or saving closes the comparison. Escape inside it returns focus to **Since last save**.

### Inspect incoming calls

In **F8 → Diagram**, choose **Callers** to see verified direct calls to the active declaration in this file. When Callers is the only diagram, it opens directly. A function can have callers even if it makes no calls itself. The map uses the live JavaScript, TypeScript, Python or Rust buffer, including unsaved changes. It does not search the workspace or read other files.

Arrows point from call sites to the declaration. Use the arrow keys, Home or End to move between nodes. Click or press Enter or Space to inspect a line excerpt without moving the editor caret. Escape closes the details and returns focus to the node. Choose **Show source** to reveal a call, including inside a fold, then **Back** to return to the declaration.

The map shows up to 12 distinct caller names and line pairs in source order. Calls by the same caller on one line share a node. Calls on different lines stay separate. An ellipsis marks a shortened excerpt. **Partial map** means the available evidence may be incomplete. Editing or switching blocks clears the selection.

### Follow a call path

Choose **F8 → Diagram → Call path** on a block with calls in JavaScript, TypeScript or Python source. In [Rust](#rust-source), the option appears only when a top-level free function has a direct call linked to a local definition. Both hops use the same conservative Rust lookup. Glimpse checks the current buffer on demand, including unsaved edits and folded code. The tree follows verified calls to definitions in this file up to two calls deep. It never opens other files or runs the code.

Focus a function name with the keyboard or hover over it to preview its local summary when available, including at the second hop. The preview leaves the editor position and folds alone. Call sites and cycle markers show no preview.

Select a name to jump to its definition, or **Call · L…** below it for a specific call site. Use Tab or the arrow keys to move, Home or End for the first or last link, and Enter or Space to jump. **Back** returns to the starting declaration. Switching blocks or editing dismisses the path. Choose **Call path** again to inspect the new source.

**Cycle** marks a link back to an ancestor and stops that branch. The view groups repeated calls by line and shows up to eight distinct declarations and twelve links. **Partial path** flags incomplete results. Unresolved calls stay in Relationships. If no local link can be verified, the view says so.

### Inspect workspace dependencies

Choose **F8 → Diagram → Dependencies** in a workspace JavaScript, TypeScript, Python or Rust block that uses a [supported relative import](#peek-at-an-imported-definition). The map groups imported names and aliases by module. It uses the live buffer and checks up to 16 distinct specifiers on disk only when you choose Dependencies. The [native lookup](src-tauri/README.md#f8-diagram-dependencies) returns paths only. It follows no transitive imports and executes no code.

**Unresolved** means a module path could not be verified. **Not checked** marks entries outside the batch. **Partial dependencies** means some imports may be missing or unchecked. Use the arrow keys to move between names and Enter or Space to reveal actions. **Import · L…** jumps to the import and **Back** returns to the block. For resolved modules, **Peek** reads the definition on request. **Open in reference** checks the path and export again. A verified path alone does not establish that the named export exists.

Editing, switching blocks or changing folders dismisses the map. To refresh a changed path, switch to **Relationships** and choose **Dependencies** again.

### Trace early exits

In **F8 → Diagram**, choose **Flow** for a supported JavaScript, TypeScript, Python or Rust function or method. Flow shows simple chains of up to four conditions with a direct exit on each Yes branch and a final fallback. **Relationships** returns to the call diagram.

Use **Expand diagram** for more room. Short flows run left to right when space allows. Longer chains place early exits beside their conditions. Narrow panels stack the steps vertically. Resizing keeps the selected path, open details and keyboard focus.

For JavaScript and TypeScript early returns, Flow shows the current local block summary when available. Select a condition to see its verified behavior alongside the **No** destination. If the evidence is incomplete, clipped or ambiguous, Flow keeps the route directions. **Show source** still jumps to the cited line.

Python Flow shows `if` and `elif` predicates with their original `return` or `raise` statements, including a final exit after the guards or in an `else` branch. When a supported Python block has no calls, Diagram opens directly in Flow. Type stubs (`.pyi`), complex blocks and incomplete code omit Flow. JavaScript and TypeScript guards keep their parenthesized conditions and `return` or `throw` labels.

Python Flow also supports a function containing only a `match` on a single identifier after an optional docstring. The first matching `case` selects its `return` or `raise`. If no literal matches, `case _:` handles the remaining values. Select a pattern or statement to inspect its own line. Flow requires one to four distinct plain unescaped strings or nonnegative decimal integers of the same type, a final wildcard and a single simple exit per case. Guards, captures, complex patterns and partial parses omit Flow.

JavaScript and TypeScript Flow also shows simple single-line `const` declarations before or between early returns. Follow **No** to the first intervening declaration, then continue in source order. Select a declaration and choose **Show source** to inspect it. For two to four guards returning the same literal, Flow supports one to four declarations and a final comparison. Extra statements or declarations after the last guard omit Flow.

Flow also recognizes one simple `const`, one `if` that returns a literal early and a final `return` with a direct call. In the reader fixture’s `readCache`, **Yes** returns `null` for an undefined entry. **No** reaches `return JSON.parse(entry)`. Choose **Show source** to reveal that line or **Evidence → Trade-offs** to see why malformed input can throw a `SyntaxError`.

For a JavaScript or TypeScript function with a single `try { return JSON.parse(raw) } catch { return null }`, **Flow** traces one call. **Yes** returns the parsed value, including valid JSON `null` or `false`. **No** means the call threw and the catch block returns its literal fallback. Select either return and choose **Show source** to see the exact statement. This view requires a direct, unshadowed synchronous parse of one identifier and a simple literal fallback. Incomplete handlers and multiline labels omit Flow.

For a simple JavaScript or TypeScript ternary such as `return condition ? first : second`, Flow shows the condition and both expressions as written. This also works for concise arrow functions. **Yes** selects the first expression for a truthy condition. **No** selects the second for a falsy condition. Diagram opens directly in Flow when there are no call or import relationships. Nested ternaries and incomplete expressions omit Flow.

For JavaScript and TypeScript, Flow also supports a function whose only statement is a `switch` on a single identifier. Each **Yes** follows a strict equality match (`===`) with the displayed literal. **No** continues to the next case or, if none match, the final `default` exit. Select a case to inspect its source line. Flow requires one to four distinct simple literal cases and a final default, each with a single direct `return` or `throw`. Fallthrough, `break`, computed tests and ambiguous matches omit Flow.

Rust Flow shows up to four top-level `if` guards that each return immediately, followed by an explicit return or a simple final expression. The diagram keeps the original predicates and exit text, including semicolons. A final expression appears as written. Without outgoing calls, **Diagram** opens Flow first. With direct calls, switch between **Relationships** and **Flow**. A resolved local call also makes [Call path](#follow-a-call-path) available. More complex branches, intervening statements and partial blocks omit Flow.

Rust Flow also supports a final `match` on one identifier, such as `match mode { 1 => first(), 2 => second(), _ => other() }`. The first matching arm supplies the result. **No** continues to the next pattern, ending at the wildcard `_` if no literal matches. Select a pattern or result to inspect its own source line. Flow requires one to four distinct literals of one kind (plain unescaped strings or unsuffixed decimal integers), a final wildcard and one simple expression per arm. Guards, bindings, nested patterns and incomplete matches omit Flow.

Choose **Yes** to trace a condition’s exit or **No** to continue to the next condition or fallback. Choosing a later branch includes the preceding No routes. The diagram reflects the current source, including unsaved edits. It never runs the code. Use Tab or the arrow keys to move between controls.

Select a condition or exit by click, Enter or Space to see its route and an excerpt of the linked line without moving the caret. Lines longer than 160 UTF-16 units are marked as shortened. **Show source** jumps to the full line. Escape closes the details, clears the trace and returns focus to the node. Editing or changing blocks clears the selection.

### Find workspace callers

Open a file from the current workspace and save any source edits. In **F8 → Context**, choose **Find workspace callers** in the evidence view. Only this action starts a disk search.

- In JavaScript and TypeScript, select a directly exported named function or a supported function assigned to an exported constant.
- In Python, select an unambiguous, undecorated top-level function in a `.py` file. For `foo` in `src/helpers.py`, Glimpse checks other `.py` files in `src/` for a single-name module-level import such as `from .helpers import foo as bar` and a direct call such as `bar()`. Unaliased imports work too. Methods, nested functions as targets, stubs, package imports and other directories are outside this lookup. A same-named sibling directory makes the import ambiguous. Glimpse checks source without executing Python or predicting runtime behavior.
- In Rust, select a unique, unannotated top-level `pub fn` in a sibling module file. For `pub fn run() {}` in `src/helper.rs`, only `src/main.rs`, `src/lib.rs` and `src/mod.rs` qualify. Each caller needs `mod helper;`, `use self::helper::run;` and a direct call such as `fn start() { run(); }`. A competing `src/helper/mod.rs` rules out the match. The same [Rust sibling checks](src-tauri/README.md#rust-sibling-modules) apply as in Peek. Aliases, attributes, nested modules, methods and macros are outside this lookup.

Glimpse narrows the workspace search to eligible caller paths for the active file before applying text search limits. It searches for the function name, checks candidate files for calls bound to supported named imports, then verifies each relative import against the active file. Results are grouped by path. Each excerpt highlights the callee and gives its one-based line and UTF-16 column. An ellipsis marks a shortened line. Select an excerpt to open the caller. Glimpse rereads the complete caller from disk (up to 512 KiB), checks the relative path and verifies the same direct call, imported name, local name, module specifier, line and column. The usual discard prompt still applies. Before switching files, Glimpse checks the active file, workspace access, import resolution and exact caller text again. If any check fails, the current file and note draft stay open. Run **Find workspace callers** again to refresh stale results.

**List** shows every verified group returned by the scan. Switch to **Map** to see up to 12 caller files in result order, with arrows pointing to the active declaration. Labels use the shortest distinct path suffix. The map reports how many additional files are available in List. Both views retain scan warnings. Switching views and inspecting a file use the same results without rereading disk.

Use the arrow keys, Home or End to move between files. Press Enter or Space to reveal the full workspace-relative path and call excerpts. Tab moves to the open actions. Escape collapses the excerpts and returns focus to the file. Selecting a different file or switching views cancels a pending caller review.

Choose **Open in reference** below a call to keep the active file open. Glimpse rereads the caller from disk, checks the call at the same line and column against the original import and local name, then verifies that the module still resolves to the active file. The reference selects the callee.

**Partial results** reports search limits, skipped entries, incomplete parsing or failed checks. The lookup examines up to 24 distinct candidate files within 2 MiB of UTF-8 source, stopping early if the next 512 KiB peek could exceed the budget. [Find in Files limits](src-tauri/README.md#find-in-files) also apply. Only unambiguous, [verified relative imports](src-tauri/README.md#verify-workspace-callers) are shown. Default exports, re-exports, package imports, indirect calls and dynamic dispatch are outside this lookup.

Results reflect disk snapshots and can become stale. **Cancel caller search** stops further checks. Hiding the results, changing blocks, editing, changing folders or closing Context discards them. No caller index is saved.

### Preview local context

In **F8 → Context**, choose **Preview context** under the signature. The preview includes the complete selected block from the current buffer, including unsaved changes and folded lines. It shows the file name, editor revision, one-based line numbers, UTF-8 byte counts and zero-based UTF-16 offsets. Offsets count each line ending as one character and exclude the end position.

In JavaScript and TypeScript, use Tab and Space to include attached documentation, referenced imports or local definitions. An import adds its declaration only.

In Python `.py` files, select **Referenced import** to include a supported sibling import statement or **Local definition** to include a directly called helper’s full declaration and body. Choose either or both independently. Repeated calls share one checkbox. Only unique, undecorated top-level helpers qualify. Shadowed names, attribute calls, recursion and stubs are excluded. Selecting a helper leaves its own callees out, and including an import never reads the other file.

In Rust, **Local definition** offers a same-file free function called directly by the selected function. Repeated calls share one checkbox. Selecting a helper includes its exact declaration and body, without its preceding doc comments or further callees. Recursive calls never add a second copy of the selected function. The [Rust linking limits](#rust-source) apply.

All optional ranges start unchecked. Editing the buffer or switching blocks closes the preview and clears the selection. The preview reports unchecked ranges and flags incomplete range lists. If the editor cannot verify a complete block, copying is unavailable.

For a file opened from the current workspace, choose **Attach workspace excerpt…** to search that folder’s file list. Select another eligible UTF-8 text file (up to 128 KiB on disk), enter the first and last line numbers (one-based, inclusive) and review the excerpt. Press Enter or choose **Include excerpt** to append it. Escape cancels the picker or range form and returns focus to the attachment action.

For [supported workspace imports](#peek-at-an-imported-definition) in JavaScript, TypeScript, Python and Rust, choose **Attach imported definition…** in **F8 → Preview context**. Select a name used by the active block and choose **Include definition** to read its module from disk. The full module must fit within 128 KiB and be a different file. Glimpse includes only the exact whole lines of a unique declaration. If a neighboring statement shares those lines, the definition is unavailable. Review the relative path, lines, byte count and combined source before copying.

Combine manual excerpts and imported definitions from **up to four distinct workspace files**, one excerpt per relative path. **Remove excerpt** affects only its file. To change a range, remove it first and add it again at the end. Closing the preview, editing the buffer or changing blocks, files or workspaces clears all excerpts. Attachments stay local and are never saved.

**Omit from copy** appears when local checks flag possible sensitive text. The checks cover the combined preview, including attachments, and can miss sensitive text. They report up to ten warnings. Each **Preview line** counts from 1 in the combined text, including blank separators. Check a line to replace its entire contents with `[omitted]` in the preview and clipboard only. For recognized multiline backtick and triple-quoted values, checking the key also omits the value through its closing line. Blank lines before the opening quote stay intact. Omitting a recognized private key header covers its matching footer and everything between them. A missing or ambiguous delimiter can block copying. Review the entire preview before sharing. Line endings stay intact and the copy limit uses the updated byte count. Nothing is omitted automatically. Source files and **Review AI access** stay unchanged.

Changing same-file ranges or adding or removing excerpts can shift preview line numbers. If this clears any checked omissions, **Copy selected context** stays disabled through further changes, even if no lines are flagged. Review the new preview, reapply any omissions you need and check **I reviewed the new selection**. Copy limits and attachment checks still apply.

Changing the selected ranges or adding or removing an excerpt resets line choices. Review them again before copying. Changing the copy limit or canceling an attachment picker keeps those choices. Toggling a line cancels pending attachment checks. The next copy still verifies every attachment in full, including omitted lines.

**Copy limit** sets a local ceiling of **8**, **32** or **128 KiB** (1 KiB = 1,024 bytes). The default is **No limit**. The exact UTF-8 total updates with each range or excerpt. At the limit you can still copy. Above it, the preview stays complete and shows how many bytes to remove before copying. Reduce the selection or raise the limit. Glimpse saves the choice with Reading settings and omits `contextLimitKiB` when unlimited. Reading → Reset restores No limit.

**Copy selected context** starts a plain-text clipboard request on your click. With excerpts attached, it releases the text only after rechecking every attached file in full on disk. For an imported definition, Glimpse resolves the import again and checks that the relative path still matches. If any path or file text changed, or a file is no longer eligible, the entire copy stops. Remove the excerpt and choose it again to refresh it. Opening an attachment chooser, changing the selection or limit, or closing the preview cancels a pending check. If the clipboard denies access or cannot accept deferred text, Glimpse reports the failure without retrying. Without an attachment, the button writes the selected text directly.

The clipboard receives only the displayed source, with current-file ranges in file order followed by confirmed excerpts in insertion order, each excluding its final line separator. The app preserves each range’s original line endings and separates ranges with two LF characters. The byte total includes these separators. File paths, labels, revision metadata and unchecked ranges are not added. Review the source itself before copying. The preview makes no network requests.

Escape inside the preview closes it and returns focus to the disclosure. Edits, block changes and source jumps dismiss the selection. Reopening starts with just the selected block.

### Peek at an imported definition

Open a JavaScript, TypeScript, Python or Rust source file through **Folder** or **Quick Open**, place the caret in a function or method and press **F8**. In the evidence view, **Peek** lists local names for supported static relative imports used by that block. Click a name or focus it with Tab and press Enter or Space. Select it again to dismiss the preview. Escape closes Context and returns focus to the editor.

In JavaScript and TypeScript, **Peek**, **Alt+F12** and **F12** can follow up to two consecutive named re-exports. For example, `lib/index.ts` can forward `helper` to `./impl`, and `lib/impl.ts` can contain just `export { helper } from './core';`. Importing `helper as work` from `./lib` then leads to the direct declaration in `lib/core.ts`.

Each forwarding file must contain a single statement with the same ASCII identifier and a relative path. The second forwarding statement is limited to 4,096 UTF-8 bytes. Glimpse displays only the final definition in Peek and rechecks the module paths when opening or refreshing a reference. The target must begin with the matching direct function, class or variable export. Leading comments or additional exports can prevent a match. Forwarding aliases, default or wildcard forwards, packages, cycles, ambiguous targets and further hops are unsupported.

**Dependencies** still maps the immediate module. Imported attachments and workspace caller searches do not follow re-exports.

In a `.py` file, Peek supports a single name imported at module scope and used directly in the active function. For example, `from .helpers import foo as bar` offers **Peek bar** and looks for one top-level function or class named `foo` in the sibling `helpers.py`. The module must be one dot followed by a simple ASCII identifier. A same-named folder makes the lookup ambiguous. External packages, parent or nested modules, multi-name imports and `.pyi` stubs are outside this lookup. Glimpse reads source only. It never runs Python or predicts runtime import behavior.

In Rust, open a workspace file named exactly `main.rs`, `lib.rs` or `mod.rs`. With an unannotated top-level `mod helper;` and `use self::helper::run;`, place the caret in `fn start() { run(); }`. **Peek run** looks for a unique top-level `pub fn run() {}` in the sibling `helper.rs`. **Diagram → Dependencies** shows `self::helper` and links to the `use` line. **Open in reference** and **Refresh** recheck the sibling path and public declaration.

Rust lookup is limited to simple ASCII identifiers and direct calls. A competing `helper/mod.rs` makes the target ambiguous. Nested modules, `#[path]`, globs, aliases, external crates and macros are unsupported. Other top-level declarations or incomplete syntax can prevent a match. Glimpse never runs a Rust build or indexes workspace callers for Rust. See [Rust sibling checks](src-tauri/README.md#rust-sibling-modules).

With **Reading → Peek insights** enabled, Peek in both **Evidence** and **Diagram → Dependencies** can show a short explanation of the imported function. Expand **Behavior** for additional observations with visible source lines beyond the summary. It starts closed for each new Peek. **Strengths** and **Trade-offs** appear separately when available. Focus or hover over a sentence to highlight its supporting line inside the excerpt without scrolling. Activate it to focus and reveal that line. The caller’s caret stays in place. The explanation uses only the verified source already loaded for Peek, with no further file reads. It describes the imported function’s syntax and makes no prediction about what happens at the call site.

Peek flags partial analysis and omits links to shortened or hidden lines. If analysis is unavailable, the excerpt and **Open in reference** remain usable. Peek insights default to on independently of **Block summaries**. Reading settings and named and portable profiles store `peekInsights: false` only when disabled. **Reset** turns them back on.

A match shows the declaration’s workspace-relative path and a read-only excerpt with original line numbers. The preview flags omitted lines after the first 24 and marks lines shortened at 240 UTF-16 code units. Edits, folds, undo and session history stay in the original file. Changing blocks, editing or closing Context dismisses the preview and ignores late replies.

**Open file** opens the displayed workspace path in the primary editor. Glimpse checks the newly opened source for a unique declaration, even if it moved. For a matching function, Context shows the new file’s local analysis and focus stays in the editor. The destination’s pinned level takes priority over the current Summary, Preview or Source level. If the declaration is missing, ambiguous or unverifiable, the file opens at its usual position. The normal discard prompts and workspace navigation still apply. Previous and Next workspace file restore reading positions without opening Context.

**Open in reference** and **Refresh** resolve the import again. Both the immediate module and final declaration must still resolve to their original relative paths. Glimpse locates the definition in the fresh source, so the selection follows a declaration that moved within the file.

Opening a file directly or choosing another folder disables Peek for the current file. Open a file through the selected folder to use it again. Packages and dynamic imports are outside this lookup. Missing, ambiguous, excluded or oversized targets and unsupported declarations can leave a definition unavailable. See [native import lookup](src-tauri/README.md#read-only-import-lookup) for resolution rules.

## Session history and saving

**History** shows the text replaced by successful saves, newest first. Choose a timestamp to preview the file as it was before that save. The preview is read-only. Escape returns to your current edits.

**Restore to editor** replaces the current buffer in one undoable edit. If you have unsaved source changes, review the confirmation and choose **Replace unsaved edits** or **Cancel**. Escape cancels the confirmation. Restoring keeps the revision’s line endings and leaves your notes and drafts intact. Use **Undo** to return to your previous text. Only an explicit **Save** writes to disk, with the usual conflict checks. Saving changed text adds the version it replaces to History.

**Clear history** asks before removing every revision for the active file. Clearing cannot be undone. It leaves the file, editor undo stack and notes intact. [Session history](src-tauri/README.md#session-history) holds up to 20 revisions and 32 MiB in memory, dropping the oldest first. Opening another file, reopening a replacement at the same path or quitting clears it.

### Local revisions

Choose **History → Local revisions → Save local revision**, then **Save locally** to keep the entire current editor text, including unsaved edits. Each confirmed save creates a separate **plaintext** snapshot in local app data. Local revisions survive file switches and restarts until you delete them. They are independent of session history, recovery drafts and the manual checkpoint. Opening, editing and saving source never add or remove local revisions.

Review the newest revision first or choose another timestamp. **Compare with editor** shows the selected revision on minus lines and current text on plus lines. Preview and comparison are read-only. **Restore to editor** asks before replacing unsaved edits and can be undone in one step. Use **Save** separately to write source. Source read-only mode allows managing local revisions and blocks restore.

Each path holds up to 10 revisions and 2 MiB of combined UTF-8 text. Empty and repeated snapshots count. Nothing expires to make space. **Delete revision** requires confirmation and removes only the selected entry. Deletion cannot be undone and does not securely erase earlier bytes. A reused path can show earlier revisions. If the list changes elsewhere, choose **Reload local revisions** and review before retrying. See [native local revision storage](src-tauri/README.md#durable-local-revisions).

### Recovery drafts

Choose **History → Recovery draft → Enable recovery** for the current open file. Every open starts with recovery off, including reopening the same path. After about 1.2 seconds without edits, Glimpse stores the entire unsaved buffer as **plaintext in local app data**, up to 2 MiB of UTF-8. Review sensitive content before enabling. Recovery writes pause while History is open and in read-only mode. Closing or switching before a write finishes can leave the latest edits out of the draft.

Glimpse checks for a previous draft when you open a file. Review its timestamp and text, especially if a path has been reused. **Compare with editor** shows the draft on minus lines and current text on plus lines. **Restore to editor** asks before replacing unsaved edits and can be undone in one step. Only a separate Save writes source. Glimpse never restores automatically. To reuse an occupied draft slot, explicitly **Allow replacement** after reviewing the draft. If a revision conflicts, writes stop. Choose **Reload recovery draft** and review it before enabling again.

**Disable recovery** stops future updates. Disabling, saving source, switching files and quitting all leave the draft in place. **Clear recovery draft** requires confirmation and turns recovery off. Clearing does not securely erase earlier bytes. Each file has one draft, separate from its manual checkpoint and session history. See [native recovery storage](src-tauri/README.md#local-recovery-drafts).

### Manual local checkpoint

Open **History → Local checkpoint** to keep one draft for the active file across restarts. **Save checkpoint** asks before storing the entire current editor text, including unsaved edits and original line endings, up to 2 MiB of UTF-8. The draft is **plaintext in local app data** until you replace or clear it. Review sensitive content before saving. Glimpse never creates, updates or clears checkpoints automatically.

**Compare with editor** shows the checkpoint on minus lines and the current buffer on plus lines. **Show preview** returns to the saved draft. **Restore to editor** uses the same unsaved-edit confirmation and single-step Undo as session revisions. Only a separate source Save writes the file. In source read-only mode you can manage and compare checkpoints, but restoring requires editing to be enabled.

**Replace checkpoint** and **Clear checkpoint** require confirmation. Neither changes source, notes or session history. After a storage error or revision conflict, choose **Reload checkpoint** and review the latest draft before retrying. Checkpoints follow the file path, so a reused path may show an older draft. Clearing is not secure erasure. See [native checkpoint storage](src-tauri/README.md#manual-draft-checkpoint).

### Check for external changes

When the desktop window regains focus, Glimpse checks the active file against its identity and exact contents at open, the last successful source save or the last confirmed reload. To check on demand, press **⌘K** or **Ctrl+K** and choose **Check for external changes**. Automatic checks stay quiet when nothing changed. A manual check also confirms an unchanged file, even when the editor has unsaved edits.

If the file changed or was replaced, choose **Compare with Disk** to inspect a fresh read alongside the live buffer. A replacement can have identical text. For a missing or unavailable file, choose **Check again**. **Save a Copy** is available when editing is enabled. **Dismiss** hides the notice without changing the saved baseline.

Checks share in-flight work and never poll, reload source or save edits. The result is a snapshot. Normal Save still checks for conflicts. See [native file operations](src-tauri/README.md#disk-status-compare-with-disk-and-save-a-copy).

### Compare with Disk and Save a Copy

When a save fails, the notice shows the file path and offers **Compare with Disk** and **Save a Copy**. Both are also available through **⌘K** or **Ctrl+K** with a file open, even before a save attempt.

**Compare with Disk** reads the file once and shows a read-only comparison with the current buffer. Minus lines are on disk and plus lines are in the editor. Use **Refresh** to read again. Escape or **Close** returns focus to the previous control. An identical text result does not guarantee the file identity is unchanged. Normal Save still checks the original file and the last confirmed text.

**Reload from Disk** appears after a comparison is displayed or the text matches. Review first, then choose **Reload from Disk → Confirm reload**. This discards unsaved source edits and clears Undo and Redo, even in read-only mode. Save or discard any note draft first and wait for note saves to finish. **Cancel** returns to the comparison. A failed read or a comparison too large to display cannot be used to reload.

Glimpse [rechecks the reviewed text and file access](src-tauri/README.md#reload-after-compare-with-disk), including the original workspace when applicable. If the file changes again, your current edits and undo history stay intact. Choose **Refresh** and review again. Success sets a fresh save baseline, keeps read-only mode unchanged and starts a new editor session with recovery recording off. A replacement file clears session history even if its text matches. Reload never writes to the source file.

**Save a Copy** writes the current buffer, including unsaved edits and original line endings, to a new file chosen in the native dialog. Choose a different, unused filename. The copy contains only source text. It is available even if the original cannot be read. Saving a copy leaves the original open and preserves its unsaved status, undo stack, note drafts and session history. To reconcile external changes, keep a copy before reloading the disk version. There is no forced overwrite.

Inline comparison uses [CodeMirror Merge](https://github.com/codemirror/merge) 6.13.0 (MIT). Large comparisons may be approximate or unavailable. See [native file limits and copy safeguards](src-tauri/README.md#disk-status-compare-with-disk-and-save-a-copy).

## Build and test

Run these commands in `apps/desktop`.

```sh
npm run build
npx playwright install chromium
npm test
npm run tauri:build
```

- `npm run build` type-checks the frontend and builds `dist`. The Tauri configuration should use `frontendDist` of `../dist` and the dev URL above.
- `npm test` runs the shell and editor tests in isolated Chromium. Shell tests use the real editor and simulated Tauri IPC to check context previews and simulated clipboard writes, command navigation, Quick Open, local notes and revision conflicts, appearance previews and persistence, folder browsing, import previews, source insights, caller navigation, block context, reading preferences, navigation, history preview, restore and clearing, shortcuts, save races, conflicts and close handling. The editor tests bundle their fixture with the desktop project’s pinned [esbuild](https://github.com/evanw/esbuild) dependency.
- `node --test tests/preview-completion.test.mjs` checks all 200 fold locations after a partial initial parse. A second run opens the first fold during parsing and checks that exactly the other 199 functions fold.
- `npm run tauri:build` runs the frontend build before the native release build. Append `-- --no-bundle` for an executable without installers.

## Native integration check

The main window needs Tauri event listen/unlisten and window destroy permissions for close requests. The shell calls `open_file` without arguments and expects `{ path, text }` or `null`. It calls `save_file` with `{ path, original, text }` and expects the backend to reject a changed original.

Use a disposable file. Save an edit, verify the disk contents, then type another edit and change the file externally. Save again and check that the external text stays on disk and the local edits remain visible. Cancel a window close, then reopen the file with explicit discard and check that undo cannot restore the previous buffer.
