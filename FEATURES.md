# Glimpse feature tracker

> **Desktop entries are historical.** They describe the app before it was simplified. See the [desktop guide](apps/desktop/README.md) for what it does now. Their links point to code that is now only in Git, up to commit `99c157d`. Terminal entries are current.

Glimpse is a free, open-source development environment for reading, writing and supervising changes to code. The desktop app and terminal viewer share a code-first design. External services may charge for their own usage.

[Product specification](docs/PRODUCT.md) · [Identity exploration](brand/index.html)

## How to update this file

Update this tracker with each implementation. Split partially delivered rows. Mark a product item complete only after testing the actual user flow on the indicated platform. Record the test, evidence and remaining limitations. Keep prototype evidence separate. No production features have shipped.

## Desktop preview

- [ ] [Whole-window walkthrough](docs/DESIGN-REVIEW.md#whole-window-walkthrough). Half-width Mac chrome, focus, scrolling and compact dialogs have targeted fixes. Native coverage and final visual sign-off remain open.

- [x] [Window composition](docs/DESIGN-SYSTEM.md#window-composition). The Mac frame uses native sidebar material, inset reading panes and a desktop tool rail. Verified live refresh with the selected file retained, the reversible light preview and Outline → Context → Flow. The compact layouts use browser fixtures.

- [x] [Native workspace and project navigation](docs/DESIGN-REVIEW.md#native-workspace-and-project-navigation). The macOS window integrates the file bar and Silver Folio welcome screen. The resizable Project explorer remembers expanded folders and scroll position during the session. Narrow windows use an overlay or drawer.
- [x] Project tree and flat file list with keyboard navigation, type-to-filter, file location, sorting, relative path copying and unsaved indicators. The optional HEAD check compares only the current saved file.
- [x] Keyboard and layout refinements for commands, Find, Context, settings, local history, Git comparison, notes and OpenCode Go review. The new provider states were exercised with synthetic responses.

- [x] OpenCode Go via an existing local CLI sign-in on macOS. The opt-in Rust test `live_cli_double` passed with a synthetic selection and Qwen3.8 Flash. The session requires explicit approval for each send. CLI sessions may be archived. Billing and direct Console inference remain unverified.
- [x] Reading settings include desktop section navigation, searchable connection controls and theme previews. Chromium tests verify keyboard navigation, cancellation without saving the draft and clearing unfinished credentials on close.
- [x] Native macOS walkthrough of the reader, grouped Context, diagrams, compact Find, temporary editing, Connections and file comparison. [Review notes](docs/DESIGN-REVIEW.md#native-reader-and-connections).
- [x] Read-only Git comparison of the active file with HEAD in a standard checkout on macOS. Verified a clean match, one added line without saving and return to a clean editor via Undo.
- [ ] Exercise a complete live send from the desktop controls. The native adapter and interface have been tested separately. Git staging, commits and hosting remain planned.

- [x] Compact Find reveals replacement controls on demand, with a keyboard shortcut to focus the replacement field. The production build and seven focused Find and Replace tests passed. Chromium and WebKit walkthroughs covered narrow and wide editors.

- [x] The editor preserves the reading position through Fold all and keeps a previously visible caret in view when the viewport shrinks. Compact relationship diagrams expose the first child. The Context resize test now waits for the new orientation before measuring both links together. An isolated build and 744 tests passed. Four Chromium walkthroughs verified the last line remained visible after a simulated save failure.

- [x] Connect a session-only Console key, review a saved selection and explicitly approve each send. The UI supports cancellation, retry, disconnect and line-linked explanations. OpenCode controls billing and Use balance can incur charges. The isolated production build and 53 focused tests passed. Four synthetic Chromium walkthroughs confirmed accurate sharing text after reopening review. No live inference was performed.

- [x] Native commands now check OpenCode Go access, reserve cancellable operations, verify the saved selection and require explicit sharing and privacy approvals. Disconnect invalidates the in-memory session. OpenCode controls billing, including Use balance. All 570 native tests passed offline. Live inference and the frontend are separate.

- [x] The launch screen pairs Silver Folio with a single primary Open file action. File headers prioritize the filename and reveal the full path on demand. Reading returns focus after Escape and toolbar hints clear when focus moves. An isolated build and all 16 focused tests passed. Integrated design review remains open.

- [x] Context groups repeated source facts and folds long documentation. Reading search supports keyboard navigation. Diagram controls retain focus after a click so Escape returns to source in WebKit. The isolated production build and 15 focused tests passed.

- [x] The editor remeasures inherited type size, keeps definition previews inside compact windows and improves fold feedback and keyboard focus. An isolated production build and 731 editor and tooltip tests passed. Chromium and WebKit comparisons covered light and dark layouts at 320 and 1120 pixels.

- [x] The native Go adapter checks model availability and usage for the current session and accepts provider-managed billing under decision 05a. The connection UI is separate. All 547 isolated native tests passed offline with no live inference.

- [x] A delayed scroll event from moving to a symbol could cancel the new definition preview. The editor now ignores that event only when its position matches the one recorded at activation. Later scrolling still cancels pending lookups. Reproduced three times before the fix. The isolated build, 733 editor and desktop checks and 68 focus checks passed afterward.

- [x] Opening Behavior, Strengths or Trade-offs now scrolls only the Context panel when needed. The first explanation stays visible alongside its heading when space allows, including above a recovery notice. Verified by an isolated production build, ten focused tests, Chromium and WebKit comparisons and 68 focus checks across four Chromium walkthroughs.

- [x] At 320 × 540, Appearance fits three full color rows and keeps the code preview height. Returning from the dialog leaves the Reading focus ring visible without covering the toolbar. Keyboard navigation and hover still show hints. Verified with an isolated production build, six focused tests and Chromium and WebKit screenshot comparisons.

- [x] Updated the desktop guides for compact file actions, disk checks and manual AI handoff. The narrow recovery test now opens History through More. The isolated production build and all three toolbar and recovery tests passed.

- [x] Read-only tests now check the lock, unchanged full document, empty status and absent dirty marker. Writable tests keep their Saved assertions. The browser harness allows 12 seconds for startup and initial editor loading while retaining four-second interaction limits. An isolated build and 14 focused tests passed.

- [x] Source links draw the focus outline inside their bounds. Returning from Context measures the jump before focusing the editor so the first line stays visible. Verified an isolated build, 727 tests and a synthetic Chromium walkthrough at 320 and 1120 px in both themes. All 68 focus and visibility checkpoints passed, including the full outline and caret row.

- [x] Review compares clean buffers with the last saved baseline after workspace preflight. It shares pending disk checks with recovery, refreshes on refocus and drops obsolete replies on selection or file changes. Unsaved text stays local. An isolated production build and 39 offline browser tests passed, including same-path reopens and delayed checks. No provider calls were enabled.

- [x] Appearance keeps the edited field and validation feedback within reach on small screens. Undo, redo, failed Apply and dismissal restore usable keyboard focus. The design guide records the signed-in blank editor walkthrough. Verified an isolated production build and four focused Chromium tests. The WebKit keyboard regression passed with extra time for initial navigation only.

- [x] When the Context panel changes shape, reveal clipped targets in Call path, Relationships and Callers. Leave already visible controls at their saved offsets. Verified an isolated production build, four Back navigation tests and two final viewport regressions covering all three views.

- [x] Search options have larger pointer targets and a visible keyboard outline. At 320 × 420 px the panel leaves 33 more pixels for code in the editable fixture. Verified an isolated production build and 726 editor and search tests, including read-only and enlarged controls.

- [x] Arrow keys, Home and End navigate the symbol trail. Escape restores the editor selection. Long names reveal the symbol and line on focus or hover. Verified the isolated production build and eight focused tests, including resizing with the compact file actions.

- [x] At 336 px and below, More groups History and Folder while keeping Save, Open, Commands and Context visible. Escape dismisses More without closing Context. The design guide records window-specific observations and their limits. Verified an isolated production build and 15 toolbar, breadcrumb, save and folder tests.

- [x] The access review leads with the subscription billing limitation and distinguishes copy and paste from connected inference. Consent and privacy details remain available. Verified an isolated production build and 22 browser tests, including disabled and unverified policy states. No live requests.

- [x] A successful copy folds the prompt for review and brings the response field into view. Ctrl+Enter or Command+Enter checks pasted JSON. Escape returns focus and cancels pending clipboard data. Verified the isolated production build and 13 synthetic handoff tests. This workflow is manual and does not enable connected inference.

- [x] At narrow widths, Fold all and Find wrap together, as do Undo and Redo. Reading levels retain their focus outlines and active label. Verified the isolated production build and 734 editor and sample tests, including large text in editable and read-only views.

- [x] Recheck the opened file against bounded disk snapshots before preparation, dispatch and acceptance. Three regressions cover same-length edits on the same file identity, including a change outside the selection during a simulated exchange. Formatting and 538 offline native tests passed. A write between the last preflight and dispatch remains possible. Live requests remain disabled.

- [x] Save failures show the reason and recovery actions first. Expand the filename for the full path. Dismiss returns focus to the active reading surface without stealing it from a dialog. Verified an isolated production build and 23 browser tests including immediate typing after dismissal and narrow light and dark layouts.

- [x] The offline Go transport now sets a 60-second timeout on each request. Regression tests cover late bytes, revocation at end of stream, cancellation inside a Unicode character and stale reviewed ranges. Formatting and 535 native tests passed in isolation. No live inference was attempted or enabled.

- [x] The folder browser offers relevant next steps when a directory is empty. Clearing an unmatched filter restores keyboard focus without another directory request. Verified an isolated production build and 15 folder tests, including pointer and keyboard paths at 320, 768 and 1160 px.

- [x] F8 groups repeated local outcomes while keeping each condition linked to its own line. Source review shows scope and sharing status once. Verified an isolated production build and 35 browser tests, including warning navigation and synthetic manual handoff. No live provider calls.

- [x] Saving from the keyboard restores editor focus when the disabled Save button loses focus. A subsequent user choice or open dialog takes precedence. Updated the read-only reload check to verify lock state and both blocked save shortcuts. An isolated build and 12 Chromium tests passed. WebKit reproduction also passed in both themes and widths.

- [x] Reading groups typography, display, summaries, context and editing preferences. Search now understands privacy and local-only terms. Verified the isolated production build, eight Chromium tests and dark and light layout walkthroughs.

- [x] Omitting a flagged value now covers recognized multiline templates, triple quotes and private key blocks. Ambiguous boundaries block copying. A matching quote on the line after a key footer is included in the omission. The follow-up build and 44 focused checks passed. Rust and editor guards also reject ambiguous whitespace around references. The first isolated run exposed an obsolete assertion expecting partial disclosure. With the paired omission changes, the production build, 59 frontend checks and 531 native tests passed using synthetic fixtures. Reviewed narrow masked and blocked previews.

- [x] The compact toolbar keeps all four reading levels in place and previews their names on hover or keyboard focus. The isolated production build and 718 editor and sample tests passed. Reviewed narrow toolbar captures in Chromium.

- [x] A modified file shows a dot beside its name. The clean state stays quiet, with save progress and accessible status preserved. Verified the isolated build, 14 Chromium tests and before/after desktop and narrow screenshots in both themes. Native VoiceOver remains unverified.

- [x] The native sender checks the original consent lease before invoking transport and immediately before executing HTTP. Revocation cannot recall bytes already sent. Formatting and 528 native tests passed offline, including synthetic revocation cases. Live inference remains disabled.

- [x] Copy prompt retains keyboard focus during workspace verification. In WebKit at 320px and 1200px, Escape now closes the prompt and the deferred fixture records zero clipboard writes. Both cases failed before the change. The isolated production build and 14 Chromium tests passed. All clipboard operations were mocked.

- [x] Readers can see that direct AI is unavailable and find manual review beside the source selection. Billing details expand on demand. An isolated production build and 19 Chromium tests passed using simulated workspace and clipboard operations. Native clipboard behavior remains unverified.

- [x] A single guard and its two outcomes can be read together at 320px without resizing the pane. More complex flows and larger text can still require scrolling. Verified an isolated production build, ten Chromium tests and narrow before/after screenshots.

- [x] The provider guide separates manual review from connected inference, identifies OpenCode’s free-model restriction and traces the guarded Go client. Checked all 42 local Markdown references and verified the official inference restriction. No live inference was performed.

- [x] Keyboard focus moves from a pending Call path to its first node as soon as it is ready. If the reader has moved on, the diagram leaves focus alone. Isolated production build and eight Chromium navigation tests passed.

- [x] Appearance temporarily hides background notices and the summary strip in narrow windows. Closing the dialog restores them. Verified an isolated build, two focused Chromium regressions and before/after preview captures.

- [x] Manual review accepts one plain or JSON-fenced response, rejects commentary and preserves the previous text on oversized input. Source and citation checks still apply. Verified an isolated production build and nine Chromium handoff tests.

- [x] The native gate retains the exact prepared body and rechecks selection and consent around dispatch. Live client construction and renderer access remain disabled. Verified formatting and 526 offline native tests against the same Rust tree using synthetic responses.

- [x] Wrapped editors remeasure on width changes to keep folded lines and gutters aligned during resizing. Verified with an isolated production build, 708 editor tests and before/after frame captures. Visible WKWebView checks covered zoom, folds and resizing.

- [x] Following a call and choosing Back in Context restores the original Call path node and scroll position. Editor history shortcuts remain separate. Verified an isolated production build, 13 Chromium tests and narrow before/after captures.

- [x] A native client accepts only the prepared Go request and limits response size, redirects and retries. Live dispatch stays disabled. Isolated formatting checks and 525 offline Rust tests passed with synthetic responses. Offline resolution selected tracing-attributes 0.1.31 in place of 0.1.32.

- [x] Quick Open keeps the top-level folder beside the path suffix and brings the active row back into view on resize. Very long folder names can still truncate. Verified an isolated production build, nine Chromium tests and before/after screenshots at 320px.

- [x] Recovery draft comparisons scroll independently of Restore and Clear. Verified an isolated desktop build and the focused Chromium regression. Before and after screenshots confirm the controls fit at 320px in Chromium and WebKit.

- [x] Call path previews stay outside the graph when following a function. On narrow screens they temporarily cover the bottom of the source pane without moving the code. Verified an isolated production build, Chromium layout regression and before/after screenshots at 320px.

- [x] Workspace readers can inspect a prompt, explicitly copy it, and validate a pasted response against the selected source. This manual workflow makes no provider calls. The isolated production build and 17 Chromium tests passed with synthetic workspace and clipboard fixtures. Reviewed narrow and wide layouts in light and dark themes.

- [x] Reading now follows the file bar as the window resizes and keeps the focused control visible. File tools, Context actions and scrollbars have clearer feedback. Verified an isolated production build and five Chromium tests, plus dark and light walkthroughs at 320px and 1120px. Native scrollbar rendering remains unverified.

- [x] The native OpenCode Go request path verifies the saved selection and workspace before dispatch and rejects stale or cancelled answers. Formatting and 520 native desktop tests passed in an isolated checkout with offline fixtures. Live inference remains disabled because a saved budget cannot prove current enforcement.

- [x] Inline summaries stay beside the gutter when panning. Escape returns focus to the editor, and active lines, fold controls and pressed summaries have distinct feedback. Verified with an isolated production build, 707 editor tests and narrow Chromium screenshots in dark and light themes. Native overlay scrollbars remain unverified.

- [x] Verified that Quick Open restores the previous reading level for a recent file and uses the global default for a new file after clearing the folder override. Isolated production build and 10 focused Chromium tests passed.

- [x] Verified focus returns to the Reading icon after theme changes. Isolated production build and 13 focused Chromium tests passed.

- [x] Explore sample supports behavior search and local observations in read-only and temporary copies. Isolated build, 27 browser checks and 663 offline Rust tests passed.

- [x] The desktop quickstart walks through Flow, Call path, temporary edits and reset. Verified the sequence in Chromium and checked relative links.

- [x] Context search opens the selected local strength or trade-off on arrival. Isolated production build and 37 offline checks passed.

- [x] F8 Evidence offers behavior search from the active function. Isolated build and 35 browser checks passed.

- [x] File summaries stay next to the gutter during horizontal scrolling. Isolated build and 718 offline tests passed.

- [x] Explore sample now supports temporary edits, live diagrams, Changes from original and discard confirmation. Isolated production build and 29 offline checks passed.

- [x] Since last save compares cited strengths and trade-offs across edits. Isolated production build and 717 offline checks passed.

- [x] Context and Browse block summaries explain verified Promise.allSettled calls. Isolated production build and 712 offline checks passed.

- [x] Narrow editor toolbar keeps Redo alongside Undo at 320px. Isolated build and 700 offline checks passed.

- [x] File bar icons with focus and hover hints keep more room for breadcrumbs. Isolated production build and 31 offline checks passed.

- [x] Compact code pane focus mark with high-contrast fallback. Isolated production build and 693 editor tests passed.

- [x] Object summaries identify shorthand fields and simple renames. Isolated build and 695 offline checks passed.

- [x] Context now keeps the declaration compact with optional signature disclosure. Isolated build and 31 offline checks passed.

- [x] Local filter and map summaries identify named callbacks and direct property reads. Isolated production build and 696 offline tests passed.

- [x] Local calls can be searched by verified target summary. Isolated production build and 27 offline tests passed.

- [x] Call path previews verified local summaries on hover or keyboard focus across two hops. Isolated build and 703 offline checks passed.

- [x] Since last save compares verified local summaries and preserves numeric guard comparisons across edits. Isolated production build and 698 offline checks passed.

- [x] Toggle word wrap from Commands or Alt+Z in Windows and Linux source panes. Production build and 17 offline browser checks passed.

- [x] Read-only level changes preserve the active declaration and toolbar focus. Isolated production build and 700 editor and browser checks passed.

- [x] Shift+Enter and Shift+click reveal a file summary’s implementation directly. Production build and 691 focused offline checks passed.

- [x] Browse block summaries from empty Context and use Back to return to the original position. Isolated production build and 13 browser checks passed.

- [x] Provider previews distinguish literal ellipses from clipping markers using exact excerpt boundaries. Isolated production build and 113 offline intelligence and caller checks passed.

- [x] Provider evidence previews highlight the cited span within visible code when unambiguous. Production build and 107 offline intelligence checks passed. No live route enabled.

- [x] Flow traces supported JavaScript and TypeScript JSON.parse return and catch paths with linked source. Production build and 684 offline checks passed.

- [x] Peek highlights a cited row on keyboard focus or pointer hover without moving the primary caret. Production build and 24 offline browser checks passed.

- [x] Explain direct JSON parsing with a literal fallback and cite the ambiguity of returning null for malformed input. Production build and 670 editor checks passed.

- [x] Following a verified function from Peek opens fresh Context at the destination without a second F8. Build and 15 isolated offline browser checks passed.

- [x] Reading → Evidence rows → On demand collapses the source list until requested and preserves keyboard jumps. Production build, 19 browser and 87 native settings checks passed.

- [x] Equivalent validated parses of the active block retain the explanation lifecycle. Isolated production build and 105 offline intelligence tests passed. Live inference remains disabled.

- [x] For matched JavaScript and TypeScript guards, show the numeric property and comparison in summaries and Flow. Sample Back and Forward preserve the reading position. Production build and 678 focused offline checks passed.

- [x] Reveal current block and Context declaration navigation unfold the relevant source while retaining unrelated folds. Production build and 695 focused offline checks passed.

- [x] Save Entire file as the summary placement across launches and profiles. Verified with 87 native and 33 browser tests.

- [x] Skim local explanations and trade-off hints directly in level 1 Outline. Verified with 674 editor and browser checks.

- [x] Follow a trade-off from a file summary directly to its source evidence. Verified with 676 editor and browser checks.

- [x] Read local guard explanations alongside branch paths in Flow. Verified with 51 browser checks offline.

- [x] Expand a branch diagram to see exits beside decisions while keeping the selected path on resize. Verified with 48 offline browser tests.

- [x] Reject punctuation-only provider claims while retaining multilingual prose and valid source operator citations. Verified with 143 native tests and 32 frontend checks offline.

- [x] Expand Behavior to see longer lists of source-linked details below a local summary.

- [x] Explore a bundled read-only session example from startup with real file summaries, Context, interactive flow and source jumps.

- [x] Read the difference between ?? and || in simple fallback returns, with a source-linked explanation of zero and false.

- [x] Go straight from Peek to the freshly resolved declaration without searching for it again.

- [x] See whether a supported final comparison includes equality directly in the local walkthrough.

- [x] Step through a block from directly below its explanation and move to isolation and preview with Tab.

- [x] Read local Rust summaries for simple return values and calls with a link to the expression.

- [x] Show optional local summaries above eligible functions across a file for this session. Activate a summary to open Context at its declaration and use Back to return.

- [x] Navigate between Rust modules and likely test files within the same crate prefix.

- [x] Quick Open prioritizes recent eligible files on empty queries. Desktop build and 16 browser checks passed.

- [x] Native ChatGPT and OpenCode Go gates reject invalid evidence before handing off candidate text. Passed 142 Rust tests and 17 frontend checks offline.

- [x] Expand syntax selection is available through Commands and Cmd/Ctrl+I with Back support. Desktop build and 662 editor and browser checks passed.

- [x] F8 explains matching JS and TS truthiness and object guards in local and imported functions. Desktop build and 665 checks passed.

- [x] Review and offline request preparation recognize split credential assignments. Copy omissions include the value opening line. Desktop build, 42 frontend and 135 native tests passed.

- [x] F8 Peek offers additional imported behavior evidence, including the Atlas validation guards. Desktop build and 36 browser checks passed.

- [x] Open a resolved import from Peek with normal workspace history and unsaved-change checks. Desktop build and 52 browser checks passed with mocked IPC.

- [x] Atlas API reading path covers folder overview, cross-file imports and the cache parse warning. Desktop build, 23 browser checks with mocked IPC, 369 native binary tests, formatting and strict Clippy passed.

- [x] F8 explains supported property and type guards with source links. Desktop build and 647 editor and reader checks passed.

- [x] F8 Flow traces guarded calls such as readCache through both return paths. Desktop build and 660 editor and Flow checks passed.

- [x] Walkthrough steps surface one local insight with trade-offs prioritized. Desktop build and 26 walkthrough tests passed.

- [x] Walkthrough snippets use parsed positions across JS, TS, Python and Rust. Desktop build and 648 editor and walkthrough checks passed.

- [x] Block explanations reject duplicate fields, including escaped keys, before checking for stale responses. Desktop build and 17 offline validation tests passed.

- [x] F8 Flow traces declarations between JS and TS guard checks, including the session fixture. Desktop build, 31 flow tests and 641 editor, notes and bookmark tests passed.

- [x] F9 notes can follow the current symbol and combine with search while retaining jump checks. Desktop build and 637 editor, notes and bookmark tests passed.

- [x] Select matches in current block supports bounded literal multi-selection and a single undo after typing. Verified with 640 editor and browser checks.

- [x] Reading settings and portable profiles support a separate explanation size. Verified with 52 browser checks and 87 native settings tests.

- [x] Select current block supports JS, TS, Python and Rust in editable and read-only buffers. Verified folded source, history, unsaved changes and palette eligibility.

- [x] Browse block summaries includes an Imports view for supported JavaScript, TypeScript, Python and Rust bindings. Verified with 669 editor and browser checks.

- [x] F8 Flow traces Python literal match cases and the wildcard exit. Verified with 640 combined editor, diagram and Python context checks.

- [x] Local review and both offline provider gates flag quoted authorization and API header literals. Verified with 46 frontend checks and 132 Rust tests.

- [x] F8 Flow traces simple Rust tail matches and explains the wildcard result. Verified with 630 editor, diagram and Rust context checks.

- [x] Flow uses parser positions to identify guard and conditional evidence on long lines. Verified with 619 editor and diagram checks.

- [x] Supported JS and TS switches now explain the default path and link trade-offs to source. Verified in 619 editor, diagram and digest checks.

- [x] Context side is searchable and portable across profiles. Left and right resize behavior verified with 26 browser and 85 native settings tests.

- [x] Switch excerpts use parsed keyword columns. Verified long lines containing duplicate exits, strings and commented-out cases in the offline browser regression.

- [x] F8 Flow traces simple JS/TS switches and links cases and exits back to source. Verified with 609 editor and diagram checks.

- [x] Validated provider previews show the cited expression even past column 160 and distinguish separate claims sharing a line. Verified with 90 offline intelligence tests.

- [x] F6 read-only block navigation retains the selected destination across layout measurement. Verified with 578 editor tests.

- [x] OpenCode Go and ChatGPT request builders ask for narrow citations on multi-statement lines. Verified with synthetic offline requests and 130 native checks.

- [x] Workspace symbols can match an exact declaration name before the result cap. Desktop build and 25 browser search checks passed.

- [x] Reading guides label verified root package.json exports, main and module targets. Conditional resolution is excluded. Verified with 19 guide and 191 native workspace checks.

- [x] Browse jump history searches the current buffer by excerpt or location and restores multi-step selections, preserving intermediate destinations.

- [x] See strengths and trade-offs for sequential awaits in Python and Rust loops. The desktop build and 593 editor and browser checks passed.

- [x] Workspace callers and walkthroughs keep separate state when their request IDs coincide. Desktop build and 29 focused checks passed without duplicate key warnings.

- [x] Inspect behavior, strengths and trade-offs at the await line of supported JavaScript and TypeScript for-of loops. Desktop build and 589 checks passed.

- [x] Search workspace symbol names with optional Ignore case while preserving exact navigation. Desktop build, 594 editor and browser checks, 187 native workspace tests, formatting and strict Clippy passed.

- [x] Use Go to Bookmark to search the current file and verify a saved anchor against unsaved code. Desktop build and 35 browser checks passed.

- [x] Reject invisible or delimiter-only citations and prose, preserving source offsets and meaningful Unicode content. Verified with 88 offline intelligence checks and 129 native tests, the desktop build, formatting and strict Clippy.

- [x] Choose Graphite, Ink Blue, Warm Paper or Silver Mist in Appearance Studio. Desktop build and 32 focused appearance and theme checks passed.

- [x] Remap seven F6 reading actions with conflict detection, live hints and portable profiles. Verified the desktop build, 594 editor and browser checks, 83 native settings tests, formatting and strict Clippy.

- [x] Start or restart a verified block walkthrough from Commands. The desktop build and 46 focused browser checks passed.

- [x] Trace Rust for, while and loop headers in Walkthrough. Desktop build and 577 editor and browser checks passed.

- [x] Follow up to two explicit same-name JavaScript or TypeScript re-exports in Peek and Go to Definition. Verified the desktop build, 57 browser checks, 184 native workspace tests, Rust formatting and strict Clippy.

- [x] Walk through for and while headers in JavaScript, TypeScript and Python. Desktop build and 575 focused checks passed.

- [x] Read source-linked summaries of simple two-call returns in Python. Desktop build and 558 editor and focused context checks passed.

- [x] Inspect excluded same-file ranges by kind and jump to their lines in Review source. Desktop build and 92 offline browser checks passed.

- [x] Review changed context before copying if a range or attachment update cleared omissions. Desktop build and 38 browser checks passed with a mocked clipboard, including omissions changed while an imported definition loads.

- [x] Read local summaries for simple returned JavaScript and TypeScript method chains. The desktop build and 550 editor and block browser checks passed.

- [x] Local explanations only keeps parser insights and skips AI access review until reload. The desktop build and 97 offline checks passed, including cancellation and profile isolation.

- [x] Follow a local call to its definition with Shift+Enter in Browse block summaries. Enter and click still select the call. Desktop build and 574 editor and navigation checks passed.

- [x] F6 then B opens Browse block summaries from supported primary editors. Verified the build and 558 combined checks. A further 20 browser checks passed after restoring forward and reversed reference selections across distraction-free mode changes.

- [x] Local calls in Browse block summaries links verified callers and definitions, up to 12 call rows per block. The desktop build and 566 combined checks passed.

- [x] Browse block summaries can filter strengths and trade-offs across up to 100 blocks, with up to four supported observations per block. Verified 553 combined checks.

- [x] Browse block summaries searches up to 100 named functions and methods in the active buffer. The build and 551 combined checks passed offline.

- [x] Source review and both offline provider gates block additional likely credentials and incomplete quoted assignments. Verified 128 native and 40 frontend checks with synthetic data.

- [x] List syntax issues searches local parser recovery positions and jumps to their source. Verified with the desktop build and 541 combined checks.

- [x] Rust fallback summaries identify explicit values, defaults and callbacks without assuming types. Verified 514 editor checks and the desktop build.

- [x] Workspace file history is searchable in the palette without a disk scan. The desktop build and 538 combined checks passed.

- [x] Reading → Workspace level saves an optional local opening level per folder. Verified 344 native tests and overlapping browser runs of 49 and 24 checks with mocked IPC.

- [x] Invalid injected responses show a validation failure without exposing rejected content. Verified the build and 539 combined checks offline.

- [x] Find related tests or source searches eligible workspace filenames without running tests. The build and 539 combined checks passed.

- [x] The folder guide prioritizes eligible JavaScript and TypeScript package main paths. Verified 173 native workspace tests, 19 guide and browser checks and the desktop build.

- [x] The command palette accepts keyboard shortcut queries and platform equivalents. Verified with simulated platform input in the 527-check run.

- [x] Python summaries show the named exception handler and return fallback for supported functions. Verified 503 editor checks.

- [x] Local source review displays exact line counts and UTF-8 bytes for the normalized selection. Verified the desktop build and 527 combined checks.

- [x] Local JS and TS summaries distinguish synchronous throws from awaited rejections in simple catch fallbacks. Verified the desktop build and 500 editor tests.

- [x] Injected explanation requests can be cancelled and manually retried after source checks. Verified in 22 focused offline browser checks. Live providers remain disabled.

- [x] Same-file Call path and Callers preview visible lines without moving the reader. The desktop build and 22 focused browser checks passed.

- [x] Side-panel walkthroughs, Flow and Relationships highlight visible source on focus and hover. The desktop build and 529 combined Chromium checks passed.

- [x] Hovering or focusing an explanation or source evidence row highlights its visible line without unfolding or moving the editor. Verified 524 Chromium checks with offline fixtures.

- [x] Reading preferences and profiles support 3, 5 or 10 visible Context evidence rows. Default 5. Verified 81 native settings and 23 browser checks.

- [x] Explanation validation rejects repeated summaries, strengths and trade-offs even when they cite different lines. The desktop build and 550 combined editor and intelligence checks passed.

- [x] JS and TS walkthroughs link try, catch and finally steps to their source lines, excluding nested callbacks and classes. Verified with the desktop build and 489 editor checks.

- [x] Offline ChatGPT and Go parsers reject duplicate keys in nested response objects before matching source targets.

- [x] F8 Context supports repeated previous and next block navigation, including folded and read-only source. An open Walkthrough restarts at step one on explicit steps within the same snapshot. Ordinary switches collapse it.

- [x] [ChatGPT authorization checks](apps/desktop/src-tauri/src/explanation_gate/tests/candidate/authorization.rs) reject changed authorization and model mismatches. Verified 120 library tests and three integration tests offline.

- [x] [Manual retry](apps/desktop/tests/intelligence-retry.test.mjs) revalidates the active block after resolver failures. Tested offline only.

- [x] [Python conditional returns](apps/desktop/tests/python-conditional-flow.test.mjs) support summaries and keyboard traces. 479 browser editor checks passed.

- [x] [Budget rollover](apps/desktop/src-tauri/src/budget/tests/rollover.rs) carries unsettled holds across periods. Nine Rust tests passed with synthetic values.

- [x] [Source evidence](apps/desktop/tests/source-evidence.test.mjs) shows five rows before expansion. 15 browser checks passed.

- [x] [Explanation status](apps/desktop/tests/intelligence-lifecycle.test.mjs) covers pending, failure, cancellation and a 15-second timeout for injected resolvers. Local analysis stays immediate.

- [x] [Conditional diagrams](apps/desktop/tests/conditional-flow.test.mjs) trace truthy and falsy results of supported JS and TS ternaries. Verified keyboard and source jumps.

- [x] [Go availability checks](apps/desktop/src-tauri/src/go_gate/tests/roundtrip/availability.rs) reject stale and mismatched model evidence at both boundaries. Verified 110 library and three integration tests offline.

- [x] [Warning jumps](apps/desktop/tests/intelligence-warning-jump.test.mjs) reveal flagged source through folds without exposing values in labels. Browser checks and seven native preflight tests passed.

- [x] [Conditional summaries](apps/desktop/src/editor/conditionalSummaryChecks.mjs) describe simple JS and TS ternaries locally. 473 Chromium editor checks passed.

- [x] [Go catalog checks](apps/desktop/src-tauri/src/providers/go/catalog.rs) validate synthetic availability evidence for the current authorization. 103 native library tests passed.

- [x] [Workspace file history](apps/desktop/tests/workspace-history.test.mjs) restores reading positions across up to 32 files in the current session. Four history and 11 pin checks passed.

- [x] [Source warnings](apps/desktop/src/editor/sourceWarnings.test.mjs) distinguish simple variable references from mixed literal assignments. Six editor checks and 100 native library tests passed.

- [x] [Context colors](apps/desktop/tests/appearance-context.test.mjs) support independent explanation, strength and trade-off overrides in both palettes. 21 native appearance tests passed alongside browser checks.

- [x] [Appearance comparison](apps/desktop/tests/appearance-compare.test.mjs) preserves editor and draft history. Verified dark, light, system and narrow layouts.

- [x] [Promise.all insights](apps/desktop/src/editor/promiseAllChecks.mjs) describe result order and rejection for supported JS and TS calls. 468 editor checks passed.

- [x] [Selection privacy](apps/desktop/src-tauri/tests/selection_privacy.rs) blocks common literal credentials and private key headers before request creation. Detection is incomplete. Both native gates passed synthetic regressions.

- [x] [Go access details](apps/desktop/src/intelligence/OpenCodeGoDetails.tsx) explain the disabled state and selection privacy. 21 browser checks passed.

- [x] [Forwarded definitions](apps/desktop/tests/reexport-peek.test.mjs) support a single explicit same-name JS/TS re-export. 65 native import checks passed alongside browser fixtures.

- [x] [Go authorization checks](apps/desktop/src-tauri/src/go_gate/tests/roundtrip/authorization.rs) reject replaced sessions before releasing a candidate. 96 offline library tests passed.

- [x] [Expand diagram](apps/desktop/tests/diagram-expand.test.mjs) preserves traced branches, editor selection and undo. Verified narrow layout and restore behavior.

- [x] [Named re-export lookup](apps/desktop/src-tauri/src/workspace/imports/lookup/reexport.rs) checks the first forwarding module internally. 56 workspace import tests passed.

- [x] [Go session binding](docs/PROVIDERS.md#account-and-authorization-binding) rejects mixed or revoked evidence. Four binding regressions passed.

- [x] [Selection settling](apps/desktop/tests/intelligence-settling.test.mjs) cancels stale injected requests during skimming. 44 offline checks passed.

- [x] [Context resizing](apps/desktop/tests/context-resize.test.mjs) supports pointer, keyboard and reset. 13 browser checks passed with simulated native IPC.

- [x] [Rust walkthroughs](apps/desktop/src/editor/rustWalkthroughChecks.mjs) identify possible early exits and match arms. 455 Chromium editor checks passed.

- [x] [Multiline provider citations](apps/desktop/tests/intelligence-provider-evidence.test.mjs) land on the first substantive line. Verified keyboard and hover previews offline.

- [x] [OpenCode Go offline round trip](apps/desktop/src-tauri/src/go_gate/tests/roundtrip.rs) rejects expired access, cancelled leases, mismatched targets and stale code. 88 library tests and one integration test passed.

- [x] [Go message parsing](docs/PROVIDERS.md) rejects unexpected response or billing details offline. 81 Rust library tests passed. Live compatibility is unverified.

- [x] [Python exception clauses](apps/desktop/src/editor/pythonExceptionChecks.mjs) appear in F8 Walkthrough. The Chromium editor suite passed 451 checks.

- [x] [Open block diagram](apps/desktop/tests/diagram-command.test.mjs) is available from Cmd/Ctrl+K for supported blocks. Verified with browser tests.

- [x] [Provider evidence previews](apps/desktop/tests/intelligence-provider-evidence.test.mjs) work with an injected offline resolver. The shared selection fixture passes validation and stale variants are rejected.

- [x] [Go consent](apps/desktop/src-tauri/src/go_gate.rs) checks the current workspace lease and destination. Four offline tests passed.

- [x] [Selection prompt](apps/desktop/src-tauri/src/providers/tests/preparation.rs) requests relevant code spans and absolute UTF-16 offsets. All 46 offline provider tests passed.

- [x] [Go usage policy](docs/PROVIDERS.md) checks three synthetic usage windows and independently requires coverage, permission, privacy, consent and prevention of paid overflow. Nine focused tests passed. No live access.

- [x] [Walkthrough defaults](apps/desktop/src/editor/blockWalkthroughChecks.mjs) distinguish nullish and falsy fallback in JS/TS. All 405 checks in the Chromium editor run passed.

- [x] [F8 access review](apps/desktop/tests/explanation-preflight.test.mjs) distinguishes disabled OpenCode Go from unsupported ACP. Production build, 26 JS checks and four Rust checks passed offline.

- [x] [OpenCode Go feasibility](docs/OPENCODE-GO.md) documents an external CLI smoke test and replay. Live in-app access remains disabled pending enforceable billing and privacy checks.

- [x] [Offline selection round trip](apps/desktop/src-tauri/tests/offline_explanation.rs) verifies the reviewed request and rejects a delayed answer after reselection. Rust integration test passed.

- [x] [Explanation validation](apps/desktop/tests/intelligence-validation.test.mjs) rejects claims citing only closing braces or similar delimiters. Five offline tests passed.

- [x] [F8 Walkthrough](apps/desktop/tests/block-walkthrough.test.mjs) steps through up to 12 parser facts in source order for JS/TS, Python and Rust. No runtime execution. Production build and 26 combined JS checks with mocked IPC passed.

- [x] [Escaped request IDs](apps/desktop/src-tauri/src/explanation_gate/tests/candidate.rs) compare by decoded value. All seven gate tests passed offline.

- [x] [Selection authorization](apps/desktop/src-tauri/src/explanation_gate.rs) checks a scoped lease, current access and exact source at preparation and acceptance. Six offline gate checks and all 55 library tests passed. No live dispatch.

- [x] [Stream item validation](docs/PROVIDERS.md#offline-response-parsing) permits bounded metadata preceding a single answer while rejecting extra messages and tools. Twenty offline stream checks passed. Live compatibility remains unverified.

- [x] [Omit flagged lines](apps/desktop/tests/context-omissions.test.mjs) replaces explicitly selected preview lines in the copied context only. Heuristic detection can miss sensitive values. Build and 19 focused JavaScript checks passed using mocked clipboard and native calls.

- [x] [Offline stream parsing](docs/PROVIDERS.md#offline-response-parsing) rejects truncated, conflicting and canceled streams. All 42 native library tests passed. The output still requires validation against the source. No live requests were made.

- [x] [Budget reservations](apps/desktop/src-tauri/src/budget.rs) enforce shared task, day and month limits in memory. Six synthetic budget tests passed. No persistent accounting or paid execution is connected.

- [x] [Evidence previews](apps/desktop/tests/intelligence-evidence.test.mjs) show a bounded excerpt on focus or hover without changing the editor. Build and 27 focused browser checks passed with mocked IPC.

- [x] [Offline request preparation](docs/PROVIDERS.md) validates the selected model and block, requires an approved preflight and builds a bounded structured request in memory. All 23 native library tests passed. Live compatibility is unverified and no transport is connected.

- [x] [Consent scope](apps/desktop/src-tauri/src/consent.rs) models revocable, session-only permission for a workspace grant, provider, capability and destination. Seven offline tests passed. No grant command or live dispatch is enabled.

- [x] [Review source](apps/desktop/tests/explanation-preflight.test.mjs) reveals the complete normalized block and saved state only on request. Local warnings flag up to ten possible sensitive values and can miss others. Build and 24 focused JS checks passed with mocked IPC.

- [x] [Review AI access](docs/PROVIDERS.md) checks the active workspace and reports local provider policy and the selected block size. No source leaves the app, and live authorization and inference remain unavailable. Desktop build, strict Clippy, 331 Rust tests and 25 JS checks with mocked IPC passed.

- [x] [Block explanations](apps/desktop/tests/block-explanation.test.mjs) label local parser evidence. An offline-tested validator rejects stale or invalid provider results. No provider is connected. Production build and 18 focused JS tests passed using mocked shell IPC and test-only responses.

- [x] [Workspace caller map](apps/desktop/tests/workspace-caller-map.test.mjs) displays up to 12 verified caller files, with the full results in List. Native filtering narrows eligible files before content budgets. Desktop build, 154 native workspace tests and 24 focused JS checks with mocked IPC passed.

- [x] [Workspace caller opens](apps/desktop/tests/caller-open.test.mjs) recheck parsed call sites, workspace grants, module resolution and the reviewed text before replacing the active file. Desktop build, 314 native tests and 17 browser checks with mocked IPC passed.

- [x] [Caller activation tests](apps/desktop/src-tauri/src/workspace/tests/imports/verify/activation.rs) verify native behavior when caller text, target identity or workspace grants change. Import resolution alone cannot confirm a call site. All 49 native import checks passed.

- [x] [Incoming call map](apps/desktop/tests/caller-map.test.mjs) shows up to twelve distinct same-file caller sites, including unsaved excerpts, for JS/TS, Python and Rust. Desktop build, 22 browser checks with mocked IPC and 33 focused editor checks passed.

- [x] [Workspace symbol filters](apps/desktop/tests/workspace-symbol-filters.test.mjs) narrow candidates by path and declarations by kind before the result cap. Build, 144 native workspace tests and 14 focused browser tests with mocked IPC passed.

- [x] [Path contains](apps/desktop/tests/search-path.test.mjs) narrows Find in Files using a case-sensitive literal substring before candidate and content limits. Traversal limits still apply. Desktop build, 141 native workspace tests and 20 JS checks including mocked shell IPC passed.

- [x] [Copy rechecks](apps/desktop/tests/context-excerpts.test.mjs) run sequentially to avoid competing for the native session lock. The held-read regression failed before the fix and all three mocked browser checks passed afterward.

- [x] [Multi-file context](apps/desktop/tests/context-excerpts.test.mjs) includes up to four different workspace files. Copy rechecks each path and full source. Separate reads are not an atomic snapshot. Desktop build, 24 focused JS checks with mocked clipboard and IPC, and 18 native attachment checks passed.

- [x] [Cursor appearance](apps/desktop/tests/reading-width.test.mjs) switches between standard, wide and underline without remounting the reader. Profiles store overrides. Build, 79 native settings tests, 16 shell checks with mock IPC and eight focused Chromium editor checks passed.

- [x] [Distraction-free scroll regression](apps/desktop/src/editor/distractionFreeChecks.mjs) waits for selection layout before positioning the viewport. Three focused checks and 404 combined editor and completion checks passed.

- [x] [File completions](apps/desktop/tests/local-completions.test.mjs) suggest symbols from the editable JS/TS, Python or Rust buffer on Ctrl+Space or palette request. Off by default, portable with profiles. Build, 295 native tests and 45 focused browser checks passed serially with mocked shell IPC. No language server or provider requests.

- [x] [Root replacement regression](apps/desktop/src-tauri/src/workspace/tests/peek/revalidation.rs) runs on Unix because Windows holds the workspace directory against rename. All 11 macOS preview tests and formatting passed. Windows was not run.

- [x] [Find in Files options](apps/desktop/tests/search-options.test.mjs) support literal case-insensitive and whole-word matches with live buffer boundary checks. Production build, Rust formatting, 293 native tests and 411 editor and browser checks passed with mocked browser IPC.

- [x] [Workspace preview revalidation](apps/desktop/src-tauri/src/workspace/tests/peek/revalidation.rs) rejects newly excluded and replaced paths after reading. Rust formatting and all 288 native tests passed.

- [x] [Distraction-free mode](apps/desktop/tests/distraction-free.test.mjs) hides extra controls for the current document and keeps Exit, unsaved state and keyboard tools accessible. Production build and 394 editor and browser checks passed with mocked browser IPC.

- [x] [Reading width](apps/desktop/tests/reading-width.test.mjs) centers each pane at approximately 80, 100 or 120 columns or uses full width. Named profiles now have a 9 KiB combined limit. Build, Rust formatting, 284 native tests and 401 editor and browser checks passed with mocked browser IPC.

- [x] [Rust workspace callers](apps/desktop/tests/rust-workspace-callers.test.mjs) finds verified direct calls from sibling module roots to saved public functions. Production build, Rust formatting, 282 native tests and 403 editor and browser checks passed with mocked browser IPC.

- [x] [Trade-off hints](apps/desktop/tests/tradeoff-hints.test.mjs) mark supported summaries with a direct link to the active block’s evidence. Reading profiles can disable hints. Production build, Rust formatting, 276 native tests and 400 editor and browser checks passed with mocked browser IPC.

- [x] [Preview completion](apps/desktop/tests/preview-completion.test.mjs) preserves manual folds while finishing large files. The 200-function fixture retained 199 folds after opening one, up from 13 before the fix. Desktop build and 380 editor and browser checks passed with mocked IPC.

- [x] [Exact definition jumps](apps/desktop/tests/definition-offset.test.mjs) distinguish same-line declarations. Corrected Python method lookup, Rust error propagation and occurrence scrolling. Desktop build and 386 editor and browser tests passed with mocked IPC. Initial preview reaches 200 functions when untouched.

- [x] [Peek insights](apps/desktop/tests/peek-insights.test.mjs) show evidence from verified imported functions. Production build, formatting, 274 native tests and 395 serial editor and browser checks passed with mocked IPC. A concurrent run returned null for one bounded analysis fixture.

- [x] [Attach imported definition](apps/desktop/tests/import-attachments.test.mjs) includes a selected whole-line declaration in Preview context. Copy rechecks the resolved path and full file. Production build, Rust formatting, 272 native tests and 391 editor and browser checks passed with mocked browser IPC.

- [x] [Symbol breadcrumbs](apps/desktop/tests/symbol-breadcrumbs.test.mjs) optionally show the enclosing declarations in the file bar with jumps and Back. Production build, Rust formatting, 269 native tests, 360 editor checks and 13 browser checks passed with mocked shell IPC.

- [x] [F12 imported definitions](apps/desktop/tests/import-reference.test.mjs) opens a verified definition in the read-only reference pane while keeping primary edits and navigation intact. Production build, Rust formatting, 267 native tests and 378 editor and browser checks passed with mocked browser IPC.

- [x] [Alt+F12 imported previews](apps/desktop/tests/import-tooltip.test.mjs) show bounded definitions for supported workspace calls with local definitions taking priority. Production build, Rust formatting, 264 native tests and 375 editor and browser checks passed with mocked browser IPC.

- [x] [Inline summaries](apps/desktop/tests/inline-summary.test.mjs) optionally place the active summary above its declaration. Select it to open Context. Profiles remember placement. Production build, formatting, 259 native tests and 370 Chromium editor and shell checks passed using mocked shell IPC.

- [x] [Rust sibling Peek](apps/desktop/tests/rust-peek.test.mjs) links simple self imports in main.rs, lib.rs and mod.rs to public sibling functions through Evidence, Dependencies and reference. Desktop build, formatting, 258 native tests and 369 editor and browser checks passed with mocked browser IPC.

- [x] [F8 Dependencies](apps/desktop/tests/dependencies.test.mjs) groups direct workspace imports, checks up to 16 modules on demand and opens verified definitions in Peek or reference. Desktop build, 253 native tests and 347 combined editor and dependency tests passed. Browser checks mock IPC.

- [x] [Syntax palette](apps/desktop/tests/appearance-inheritance.test.mjs) customizes classes, parameters and punctuation separately. Passed desktop build, 248 native tests, formatting and strict Clippy, 24 browser tests and 340 editor tests.

- [x] [Reading settings search](apps/desktop/tests/reading-search.test.mjs) finds controls, per-language tab widths, Profiles and Appearance. The build and 350 combined editor and browser checks passed, including keyboard filtering, narrow windows and save retries.

- [x] [Multi-guard summaries](apps/desktop/src/editor/multiGuardChecks.mjs) link matching early returns and the final comparison separately in supported JavaScript and TypeScript functions. Build and editor checks passed including an unsaved comparison edit, undo and malformed source.

- [x] [Selection copying](apps/desktop/tests/selection-copy.test.mjs) offers visible excerpts or exact selected source including folds. Desktop build and 353 editor and browser tests passed. Clipboard tests used mocks for denial, line endings and hidden ranges.

- [x] [Block treatments](apps/desktop/tests/block-treatment.test.mjs) offer Minimal, Document, Bordered and Indent guides across both panes and portable profiles. Passed the desktop build, 347 editor and browser tests, 246 native tests, formatting and strict Clippy.

- [x] [Reference reading levels](apps/desktop/tests/reference-split.test.mjs) switch between Summary, Preview and Source independently. The desktop build and 339 editor and browser tests passed, including keyboard access at narrow widths, target reveal and undo isolation.

- [x] [Preview lines](apps/desktop/tests/preview-lines.test.mjs) selects one to five representative body lines in level 3, defaulting to three. Passed the build, 336 editor and browser tests, 244 native tests, formatting and strict Clippy.

- [x] [Python sequential awaits](apps/desktop/src/editor/pythonAwaitChecks.mjs) link the first await to behavior and the second to a timing trade-off. Desktop build and 315 editor tests passed, including unsupported and edited calls.

- [x] [Python context definitions](apps/desktop/tests/python-context-definitions.test.mjs) offer local helpers and imports independently. Desktop build, 311 editor tests and five browser workflows passed, including exact endings, copy limits, stale edits and unsupported declarations.

- [x] [Branch details](apps/desktop/src/context/flow/BranchDetails.tsx) explain each route and show the current source line on demand. The build and 12 browser tests passed, including keyboard focus, long excerpts and stale edits.

- [x] [Rust context definitions](apps/desktop/tests/rust-context-definitions.test.mjs) let readers include a verified helper in a local preview. Definitions start unchecked. The desktop build and 311 editor and browser checks passed, including shared-line ambiguity, exact endings and stale selections.

- [x] [Rust Call path](apps/desktop/tests/rust-call-path.test.mjs) follows verified calls two hops deep, marks cycles and invalidates changed paths. Build, 302 editor tests and focused browser checks passed including folded navigation, second-hop edits and undo.

- [x] [Rust local calls](apps/desktop/tests/rust-local-calls.test.mjs) link supported free functions to definitions and incoming callers. Verified 318 editor and browser checks plus five shell workflows including unsaved shadowing, folded code and read-only jumps.

- [x] [Import VS Code theme](apps/desktop/README.md#import-a-vs-code-theme) previews compatible colors and token styles in one undoable step. Passed 242 native tests, strict Clippy, formatting, desktop build and 21 focused browser tests with mocked IPC. Native picker interaction remains untested.

- [x] [Syntax issue navigation](apps/desktop/tests/syntax-issues.test.mjs) cycles through parser recovery positions on demand, including read-only files. Build and 306 focused editor, command, syntax and reference tests passed.

- [x] [Palette editing commands](apps/desktop/tests/commands.test.mjs) move, duplicate, indent and comment lines or select the next occurrence. The build and 296 editor, palette and reference tests passed including folded edits, CRLF undo and read-only behavior.

- [x] [Rust focus dimming](apps/desktop/tests/focus-dimming.test.mjs) keeps function attributes in focus and skips uncertain or oversized blocks. Verified in the editor and browser including independent reference panes and read-only mode.

- [x] [Auto-close pairs](apps/desktop/tests/smart-pairs.test.mjs) is opt-in across live settings and portable profiles. Verified desktop build, 235 native tests, 277 editor tests and focused browser coverage for toggling and legacy profiles.

- [x] [Tab widths](apps/desktop/tests/tab-widths.test.mjs) set visual tab stops to 2, 4 or 8 columns with optional JavaScript, TypeScript, Python and Rust overrides. Reading profiles retain the overrides. Main, reference and isolated views use the file language. Build, 232 native tests and 21 browser workflows passed with simulated IPC, including tab and CRLF preservation.

- [x] [Rust Flow diagrams](apps/desktop/tests/rust-flow.test.mjs) trace one to four early-return guards followed by an explicit return or simple tail expression. The diagram links to the original lines and omits unsupported paths. Build and 285 focused editor and browser checks passed with simulated native IPC.

- [x] [Isolate block](apps/desktop/tests/block-isolation.test.mjs) opens the active function or method from F8 in a read-only view with original line numbers. Find stays within the block. Enter reveals a line in the editor. Escape returns without changing folds. The build and 266 focused checks passed, followed by five browser workflows including unavailable ranges. Chromium used simulated native IPC.

- [x] [Rust Since last save](apps/desktop/tests/rust-block-changes.test.mjs) compares source evidence for uniquely matched functions and methods, including trait implementations. Added facts jump to current lines. Moved evidence alone does not count as changed. Build and 269 focused editor and desktop tests passed with simulated native IPC.

- [x] [Theme import and export](apps/desktop/tests/portable-themes.test.mjs) preview a Glimpse JSON theme as one undoable change. Apply saves the draft separately. Export creates a new file. The production build, 17 appearance tests with simulated dialogs and 229 native tests passed. Live native dialogs remain unverified.

- [x] [Rust note anchors](apps/desktop/src/editor/rustAnchorChecks.mjs) distinguish functions, inherent methods and trait implementations when matching source after a move. Earlier line anchors remain readable. Ambiguous and malformed targets stay unresolved. Verified with 268 editor and notes tests in Chromium.

- [x] [Reload from Disk](apps/desktop/tests/reviewed-reload.test.mjs) requires a comparison and explicit confirmation before discarding editor changes. The native command rechecks the active file, workspace and reviewed bytes. Identical replacements can be reopened. Pending notes and drafts block reload. Build, 225 native tests and 18 browser workflows using simulated IPC passed.

- [x] [Rust block Context](apps/desktop/tests/rust-context.test.mjs) follows the current function or impl method, including unsaved edits. F8 links documentation, syntax evidence, summaries, strengths, trade-offs and direct call diagrams to source lines. Static analysis skips macro expansion and runtime call resolution. Build, 501 desktop checks with simulated native IPC and a focused 266-check rerun passed.

- [x] [Local storage locks](apps/desktop/src-tauri/src/storage/records.rs) release at the end of each operation even if a child process retains a duplicate descriptor. Verified the regression on Unix and ran 220 native tests with default parallelism and 16 threads. Windows remains unverified.

- [x] [Rust workspace symbols](apps/desktop/tests/rust-workspace-symbols.test.mjs) find saved declarations and methods across the chosen folder. Matches preserve raw identifiers and UTF-16 coordinates. Stale targets require a fresh search. Production build, six workspace browser workflows with simulated IPC and six native scanner tests passed.

- [x] [Rust reader](apps/desktop/tests/rust-reader.test.mjs) supports syntax highlighting, four reading levels, folds, Outline and Go to Symbol on the current .rs buffer. The desktop build and 241 Chromium editor and Rust checks passed with simulated native IPC. F8 analysis and macro expansion are outside this slice.

- [x] [Function jumps](apps/desktop/src/editor/referenceNavigation.ts) let a single caret follow a verified local call with F12 and cycle through direct call sites with Shift+F12. Targets reveal through folds and support Back and Forward. Build and 264 Chromium editor and integration checks passed.

- [x] [Saved workspace pins](apps/desktop/tests/saved-pins.test.mjs) preview, save, restore or forget up to 12 relative paths and reading positions per workspace. Storage is optional and plaintext. Restore rechecks eligibility without opening files. Desktop build, 469 desktop tests with simulated IPC and 218 native tests passed. Packaged dialogs remain unverified.

- [x] [Local definition preview](apps/desktop/src/editor/definitionPeek.ts) opens with Alt+F12 on verified direct calls. It shows up to seven lines of current source and closes on Escape, edits, scrolling or focus loss. The desktop build and 253 editor and navigation checks passed in Chromium. WebKit remains unverified.

- [x] [Reference highlighting](apps/desktop/src/editor/referenceHighlightChecks.mjs) marks a verified local function and its direct calls when you select a complete identifier in JavaScript, TypeScript or Python. Editing or clearing the selection removes the marks. Analysis skips stubs, ambiguous bindings and files over 128,000 UTF-16 units. Build and 237 editor and navigation checks passed.

- [x] [Portable reading profiles](apps/desktop/tests/portable-profiles.test.mjs) export a single saved profile to a new plaintext JSON file. Imports preview the name and settings before adding a new profile. Applying settings remains separate. Build, eight browser checks with mocked IPC and six Rust checks with injected file selections passed. Live native dialogs remain unverified.

- [x] [Call path](apps/desktop/tests/call-path.test.mjs) in F8 Diagram follows direct same-file JavaScript, TypeScript and Python calls up to two hops. Jump to a definition or call site and use Back. Cycles and partial results are marked. Static analysis limits the diagram to eight nodes and twelve edges. Production build and 221 focused checks passed, including four browser workflows with simulated native IPC.

- [x] [Python local call navigation](apps/desktop/tests/python-local-calls.test.mjs) connects direct calls to unique top-level functions and back through Context and Diagram. Links reflect unsaved edits and folded code. Static analysis skips ambiguous, decorated and shadowed targets, attribute calls and stubs. Desktop build and 235 focused tests passed with simulated native IPC.

- [x] [Local revisions](apps/desktop/tests/local-revisions.test.mjs) persist manual snapshots across restarts. History shows up to ten plaintext revisions per path with a combined 2 MiB UTF-8 limit. Compare, restore with undo, or delete a selected snapshot. There is no automatic eviction. Verified 204 native tests including independent process restarts, 227 focused Chromium checks with simulated IPC, Rust formatting, Clippy and offline native and production frontend builds.

- [x] [Reading profiles](apps/desktop/tests/reading-profiles.test.mjs) save up to 12 named sets of local reader preferences. Apply preserves active edits and undo. Replacing or deleting requires confirmation. Profiles exclude themes and source. Verified four Chromium workflows with simulated IPC, seven native storage tests and a production frontend build.

- [x] [Replace All review](apps/desktop/tests/replace-review.test.mjs) previews multiple replacements or folded targets before changing the buffer. Cancel is initially focused. Apply creates one undo step and saves remain explicit. Verified the frontend build and 210 focused Chromium checks across editor, replacement and reading workflows, including short windows. Native WebKit remains unverified.

- [x] [Folder reading guide](apps/desktop/tests/folder-guide.test.mjs) shows a short attributed README introduction when available and up to three filename-based suggestions. Direct opens bypass it. Scans are bounded and respect workspace exclusions. Verified the production frontend build, 187 native tests, 221 focused browser and editor checks and 11 folder and Quick Open workflows. Chromium uses simulated IPC. Hints do not verify runtime entry points.

- [x] [Python workspace callers](apps/desktop/tests/python-workspace-callers.test.mjs) show direct calls to a saved, unambiguous top-level function from sibling Python files. Reference jumps verify the import and current alias position. This bounded syntax search excludes dynamic resolution and packages. Verified the production frontend build, 207 focused Chromium checks using simulated IPC and 181 native tests.

- [x] [Python sibling import previews](apps/desktop/tests/python-peek.test.mjs) link direct module-level relative imports and aliases in F8 to a verified sibling definition and a read-only reference split. Up to 16 links per block. The native resolver can also verify a reverse path. This is static syntax analysis, with no Python execution or package lookup. Production frontend build, 216 focused Chromium checks with simulated IPC and 181 native tests passed.

- [x] [Find Workspace Symbols](apps/desktop/tests/workspace-symbols.test.mjs) searches on-disk JavaScript, TypeScript and Python declarations by case-sensitive substring with ⌘T or Ctrl+T. Opens select the full name. Results disclose skipped files, incomplete parses and limits of 24 candidates, 2 MiB of returned source and 100 matches. Verified 170 native tests, 188 focused editor and search checks, nine browser workflows and the production frontend build. Chromium uses simulated IPC. No persistent index.

- [x] [Recovery drafts](apps/desktop/tests/recovery-drafts.test.mjs) are opt-in per open file in History. After an editing pause, Glimpse stores one plaintext draft up to 2 MiB outside the workspace. Reopening allows comparison, undoable restore and explicit clearing. Changes still waiting for the timer can be lost. Verified 164 native tests including restart and writer conflicts, a production frontend build, 186 focused Chromium checks and eight recovery workflows with simulated native commands. A forced GUI crash has not been tested.

- [x] [Reader typography](apps/desktop/tests/reading-typography.test.mjs) offers local font choices, three line spacings and optional ligatures. Live changes preserve the buffer and undo history. Font availability varies by device. Verified a production frontend build, 184 focused Chromium checks plus three typography workflows, and 159 Rust tests. Browser tests simulate Tauri commands. Native WebKit rendering remains unverified.

- [x] [Appearance Studio font styles](apps/desktop/tests/appearance-styles.test.mjs) add per-palette bold and italic controls for ten syntax categories. Live updates preserve edits, selection and undo. Existing color-only files remain valid. Verified 185 focused Chromium checks with simulated native commands, 156 native tests, a production frontend build, formatting and Clippy. Native WebKit rendering remains unverified.

- [x] [Since last save](apps/desktop/tests/block-changes.test.mjs) compares source evidence on demand in F8 for matching JavaScript, TypeScript and Python blocks. Added rows jump to current lines. Removed rows reference the saved snapshot. Ambiguous or incomplete matches can be unavailable. This compares syntax facts only. Verified a production build and 174 focused Chromium checks, including [comparison keyboard navigation](apps/desktop/src/editor/changeNavigationChecks.mjs) after clearing stale selections. Tauri events are simulated.

- [x] [External change checks](apps/desktop/tests/disk-status.test.mjs) on window focus or command distinguish changed, replaced, missing and unavailable files. Compare on demand and step through changes in disk and checkpoint views without rewriting the editor. Verified with 155 native tests, a production build, 181 focused editor and browser checks plus a [save-race regression](apps/desktop/tests/disk-status-races.test.mjs). Browser tests simulate Tauri events. Checks are snapshots, with no background watcher or automatic reload.

- [x] [Manual local checkpoint](apps/desktop/README.md#manual-local-checkpoint) keeps one explicit plaintext draft up to 2 MiB per path across restarts. Compare and restore into the editor without writing the source. All 153 native tests and 178 focused desktop checks passed. Native restart checks used disposable data. Automatic crash recovery remains pending.

- [x] [Context copy limits](apps/desktop/tests/context-budget.test.mjs) count exact UTF-8 bytes across ranges and attachments. Choose 8, 32 or 128 KiB or leave copying unlimited. Over-limit previews remain complete. The production build, 24 focused checks and 142 native tests passed. The subsequent [caret regression checks](apps/desktop/tests/reference-caret.test.mjs) cover immediate typing and undo after a reference refresh. The production build and all 189 concurrent editor, context and reference checks passed after the fix in Chromium. WebKit remains unverified.

- [x] [New File](apps/desktop/README.md#new-file) creates an empty standalone file with Cmd/Ctrl+N and opens it in Source. Existing destinations are rejected. The production build, nine focused browser checks and ten native checks passed. The live Save dialog remains unverified.

- [x] [Open in reference](apps/desktop/tests/reference-navigation.test.mjs) follows verified JS and TS imported definitions and workspace callers from Context. The primary editor keeps its position and edits. The production build and 289 desktop checks passed with mocked IPC.

- [x] [Read-only reference split](apps/desktop/README.md#read-only-reference-split) opens another eligible workspace file up to 512 KiB beside the active buffer. Resize by pointer or keyboard. Refresh explicitly to read a new snapshot. All 280 desktop checks and 131 native tests passed separately with mocked IPC and disposable files.

- [x] [Workspace pins](apps/desktop/README.md#workspace-pins) retain up to 12 relative paths and reading positions during a session. Switching reloads the file through the usual discard checks. The production build and 273 desktop tests passed with mocked IPC. Multiple live buffers remain pending.

- [x] [Python notes](apps/desktop/tests/python-notes.test.mjs) distinguish identical lines in different methods and still resolve earlier line-based anchors. [Clipboard tests](apps/desktop/tests/context-clipboard.test.mjs) check immediate activation and delayed validation for workspace excerpts. All 262 desktop and 128 native checks passed. Clipboard tests used Chromium mocks. Native WebKit remains unverified.

- [x] [Focus dimming](apps/desktop/tests/focus-dimming.test.mjs) softens lines outside the active JS, TS or Python function. Choose Subtle or Medium in Reading or toggle in Commands. Off is the default. All 252 desktop checks and 126 native tests passed separately. Chromium used mocked IPC.

- [x] [Optional root exclusions](apps/desktop/src-tauri/README.md#optional-root-exclusions) apply .glimpseignore patterns to desktop workspace lookups and Unix terminal folder browsing. Standalone file opens remain separate. All 117 native tests, 40 terminal tests and nine pseudo-terminal scenarios passed. Advanced glob behavior can differ between clients.

- [x] [Python Flow](apps/desktop/tests/python-flow.test.mjs) traces supported if and elif branches to returns and raises. Guard summaries and trade-offs link to source. All 233 desktop checks passed in Chromium with mocked IPC. Complex branches and type stubs omit Flow.

- [x] [Python Context](apps/desktop/tests/python-context.test.mjs) shows signatures, docstrings, source evidence, direct call diagrams and summaries of supported expressions. Source previews include decorators. All 224 desktop checks passed with the real parser and mocked native commands. Python source is never executed.

- [x] [Python source and stubs](apps/desktop/README.md#python-source-and-stubs) support syntax highlighting, nested outlines, qualified symbol search, folding and four reading levels. The production build and 214 desktop checks passed in Chromium with mocked native commands.

- [x] [Block summaries](apps/desktop/tests/block-summaries.test.mjs) follow the caret for supported JS and TS functions. Select the sentence to open Context and jump to the supporting line. Local syntax rules run without inference. All 206 desktop checks and 113 native tests passed separately. Packaged WebView interaction remains unverified.

- [x] [Trace early exits](apps/desktop/README.md#trace-early-exits) in F8 → Diagram → Flow for supported JavaScript and TypeScript blocks with up to four guards. Follow Yes or No to a return or throw and jump to source. All 197 desktop checks passed in the browser suite. Native WebView layout remains unverified.

- [x] [Read-only exploration](apps/desktop/README.md#read-only-exploration) locks the current session across file changes. Navigation, search and note editing remain available. Unlocking preserves unsaved changes and undo. All 190 desktop checks and 110 native tests passed separately using mocked IPC and disposable files. Native WebView verification remains open.

- [x] [Find in Files](apps/desktop/README.md#find-in-files) searches the selected workspace on disk with Cmd/Ctrl+Shift+F. Results show the first literal match per line, flag partial scans and check the target buffer before selecting text. All 170 desktop checks and 101 native tests passed separately with mocked IPC and isolated files.

- [x] [Reading display preferences](apps/desktop/tests/reading-display.test.mjs) change wrapping, absolute or relative line numbers, active-line highlighting and whitespace markers without reopening the file. Older settings remain valid. All 160 desktop checks and 93 native tests passed. Chromium used mocked IPC and native settings used isolated files.

- [x] [Compare with Disk and Save a Copy](apps/desktop/tests/disk-comparison.test.mjs) are available from the palette and after failed saves. The snapshot is read-only. Saving a copy leaves the original and dirty state intact. All 143 desktop checks and 89 native tests passed with mocked IPC and disposable files. The live Save dialog remains unverified.

- [x] [Go to Symbol](apps/desktop/tests/reader-navigation.test.mjs) filters the active JS or TS outline with Cmd/Ctrl+Shift+P. Alt+Left and Alt+Right retrace up to 64 locations per buffer. Edits clear the trail. The production build and all 135 Chromium and desktop checks passed. Native shortcut behavior remains unverified.

- [x] CodeMirror editing, JavaScript and TypeScript highlighting, fold previews, find, undo and line ending preservation. See the [editor checks](apps/desktop/src/editor/Editor.test.mjs).
- [x] React shell with dirty guards and keyboard commands. The [shell test](apps/desktop/tests/shell.test.mjs) simulates native file commands.
- [x] macOS debug bundle opened and saved a temporary file, preserved the buffer on cancellation and rejected an external change. See [native file limits](apps/desktop/src-tauri/README.md).
- [x] Live JS, TS, JSX and TSX outlines with nested symbol jumps. [Navigation checks](apps/desktop/src/editor/navigationChecks.mjs) cover repeated jumps, folds, edits and a 16,001-line file.
- [x] Session history for the current file. [Restore a revision](apps/desktop/tests/restore-revision.test.mjs) as one undoable edit or confirm clearing session history. Restore preserves line endings and waits for an explicit save. All 152 desktop checks using mocked IPC and 11 focused native history tests passed separately. Keep at most 20 prior versions or 32 MiB in memory. Switching files or quitting clears history. The [native tests](apps/desktop/src-tauri/src/history/tests.rs) and [shell checks](apps/desktop/tests/shell.test.mjs) exercise storage and preview separately.
- [x] Outline navigation and history preview verified in a separate macOS instance with a disposable TypeScript file.
- [x] [Four reading levels](apps/desktop/README.md#reading-controls) for JavaScript and TypeScript. Summary uses signatures and available documentation. Preview keeps representative lines and labels omissions. [Chromium checks](apps/desktop/src/editor/readingChecks.mjs) exercise navigation and editing. AI explanations are still pending.
- [x] Default reading level and text size persist locally. A macOS restart retained level 2 and 18 px in an isolated configuration. Custom display and summary preferences are optional. Windows and Linux verification remains open.
- [x] **F8** opens [local block context](apps/desktop/src/ContextPanel.tsx). Select a function or method to see its signature, documentation and source evidence, including folded lines. Unambiguous direct calls can link to same-file definitions. The panel flags incomplete results and caps the list at 32 facts. [Chromium checks](apps/desktop/tests/context.test.mjs) use simulated file commands.
- [x] Verified F8 Context, same-file definition jumps and Back in an isolated macOS instance. Model explanations are pending.
- [x] [Native folder commands](apps/desktop/src-tauri/README.md#on-demand-workspace-navigation) list a selected directory on demand and open eligible files. Listings expose truncation after 200 visible entries or a scan limit. Rust workspace tests use temporary directories. Name exclusions and local ignore patterns cannot identify every sensitive file.
- [x] Browse one folder at a time, filter entries and return via breadcrumbs. [Browser checks](apps/desktop/tests/folders.test.mjs) cover unsaved edits and failed switches. A disposable macOS workspace verified selection, cancellation, nested listings, Back, ignored entries, opening and saving.
- [x] **Context → Diagram** maps direct calls and imports from local syntax, groups repeated occurrences and links back to source. [Chromium checks](apps/desktop/tests/diagram.test.mjs) cover interactions and resizing. Grouped calls, definitions, Back and Evidence passed in a disposable macOS instance. Screen-reader verification remains open.
- [x] [Local insights](apps/desktop/tests/insights.test.mjs) link supported guard, return, throw, JSON parsing and sequential await patterns to source. Same-file callers use conservative binding checks. Chromium tests cover edits and navigation. This is syntax analysis, with no model or remote request.
- [x] Verified insight text, caller navigation, Back and a cross-file preview in an isolated macOS instance. Both disposable source files were unchanged.
- [x] [Peek at imported definitions](apps/desktop/tests/peek.test.mjs) from Context for supported relative workspace imports. Reads are on demand and limited to 512 KiB. Export parsing has a separate 256,000 character limit. The excerpt discloses skipped lines and shortened rows.
- [x] [Find workspace callers](apps/desktop/README.md#find-workspace-callers) checks direct named exports against local JS and TS imports on demand. Results link to verified call sites in disk snapshots. All 182 desktop checks and 106 native tests passed separately with mocked IPC and disposable files.
- [ ] Package aliases, wildcard re-exports and chains beyond two hops, persistent cross-file caller indexing and dynamic dispatch remain unresolved.
- [x] **Reading → Appearance** supports Midnight, Porcelain and system appearance, separate light and dark overrides, searchable color controls, preview, reset, undo, redo and contrast warnings. [Browser checks](apps/desktop/tests/appearance.test.mjs) exercise the studio. [Native storage](apps/desktop/src-tauri/src/settings/appearance.rs) validates the 22 supported color keys before writing.
- [x] A disposable macOS app retained Light appearance after restart. The native color picker remains unverified and contrast warnings cover common combinations only.
- [x] **F9** opens [local notes, questions and bookmarks](apps/desktop/tests/notes.test.mjs). Search and navigate by source line, relocate an unresolved note manually and keep drafts through failed saves. [Native storage](apps/desktop/src-tauri/README.md#anchored-notes) uses plaintext notes and excerpts tied to the file path.
- [x] An isolated macOS app restored a saved note and its anchor after restart. Renaming a file starts a separate collection.
- [x] **F9 → Export Markdown** writes saved notes and excerpts to a new file. [Browser checks](apps/desktop/tests/notes-export.test.mjs) cover cancellation, drafts and conflicts. [Native tests](apps/desktop/src-tauri/src/notes/tests/export.rs) use disposable paths. The system Save dialog remains unverified.
- [x] **Cmd/Ctrl+K** searches [available commands](apps/desktop/src/navigation/commands.ts). **F6** enables block navigation using J/K or arrows and folding with Space. [Editor checks](apps/desktop/src/editor/actionChecks.mjs) cover repeated actions, nested folds and ordinary typing.
- [x] **Cmd/Ctrl+P** ranks workspace paths locally after a bounded, on-demand filename scan. Partial listings are marked. A disposable macOS workspace verified nested files, ignore rules and cancellation with unsaved changes. [Browser checks](apps/desktop/tests/quick-open.test.mjs) use simulated native calls.
- [x] A disposable macOS app exercised command selection, block navigation, folding and return to editing with unchanged source.
- [x] **F8 → Preview context** shows the complete selected block, including folded and unsaved lines. Same-file supporting ranges start excluded. [Chromium tests](apps/desktop/tests/context-preview.test.mjs) check explicit copying, invalidation and mixed line endings with a simulated clipboard.
- [x] [Attach a workspace excerpt](apps/desktop/tests/context-attachments.test.mjs) to the local preview. Choose an inclusive line range from one other eligible file up to 128 KiB. Copying rechecks the attachment and stops on changes or exclusions. All 242 desktop checks and 123 native tests passed with mocked IPC and clipboard access in Chromium and isolated native files.
- [ ] Verify native clipboard behavior. No source is sent to a provider.

## Terminal preview

- [x] [Guard detection](apps/terminal/src/language/evidence/tests.rs) ignores extra comment nodes. [Python insights](apps/terminal/src/language/insights/tests.rs) recover single-statement bodies. Both regressions failed before the fixes and passed in the full offline terminal suite. Strict Clippy passed.

- [x] [Forward navigation](apps/terminal/src/viewer/tests/forward.rs) revisits recorded jumps with U or the command palette. Passed 141 unit tests, five CLI tests, PTY checks, formatting and strict Clippy.

- [x] [Command palette](apps/terminal/src/palette.rs) opens with Ctrl+K in the reader and folder browser. Passed 137 Rust unit tests, five CLI tests, the PTY suite, formatting and strict Clippy.

- [x] [Preview density](apps/terminal/src/viewer/tests/preview.rs) adjusts the body line limit from one to five during the session. Passed 133 unit tests, five CLI tests, PTY checks, formatting and strict Clippy.

- [x] [Reading guide](apps/terminal/README.md#reading-guide) suggests up to three eligible paths on demand with an optional README excerpt. Passed 129 unit tests, five CLI tests, PTY checks, formatting and strict Clippy.

- [x] [Local source insights](apps/terminal/README.md#local-source-insights) link guard exits, skipped calls and consecutive awaits to source. Passed 124 unit tests, five CLI tests, PTY checks, formatting and strict Clippy.

- [x] [Two-hop call paths](apps/terminal/README.md#two-hop-call-paths) show verified sites, shared targets, cycles and omissions. Passed 116 Rust unit tests, five CLI tests, PTY checks, formatting and strict Clippy.

- [x] [Rust local call navigation](apps/terminal/src/language/index/rust/links.rs) supports context, caller selection and definition jumps. Passed 110 Rust unit tests, five CLI tests, PTY workflows, formatting and strict Clippy.

- [x] [Session resume](apps/terminal/src/browser/resume.rs) restores line and reading level for up to 32 unchanged folder files. Passed 104 Rust unit tests, 5 CLI tests, the PTY suite, formatting and strict Clippy.

- [x] [Workspace Symbols](apps/terminal/README.md#workspace-symbols) searches function and method declarations with Ctrl+T. Passed 100 Rust unit tests, 5 CLI tests, PTY navigation and stale-file checks, formatting and strict Clippy.

- [x] [Function context](apps/terminal/src/language/evidence.rs) links explicit returns, guards, throws, raises and awaits to their source. Passed 96 unit tests, 5 CLI tests, PTY coverage, formatting and strict Clippy.

- [x] [Isolated function reading](apps/terminal/src/viewer/isolation.rs) with z limits scrolling and search to a declaration, including exact boundaries on shared lines. Escape restores the original folds, position, search and history. Verified with 90 unit tests, five CLI tests, PTY coverage, formatting, Clippy and a locked offline build.

- [x] [Find in Files](apps/terminal/src/browser/find.rs) searches workspace text on Ctrl+F then Enter. Selecting a result rechecks identity, exclusions and the exact match before revealing the line. Results report partial coverage at scan limits. Verified with 84 unit tests, five CLI tests, the PTY suite, formatting, Clippy and an offline build.

- [x] [Rust source reading](apps/terminal/src/language/index/rust.rs) highlights .rs files and supports four levels, manual folds and symbol jumps for named functions and impl methods. No call resolution, macro expansion or execution. Verified with 79 unit and five CLI tests, PTY workflows, Clippy, formatting and an offline build.

- [x] [Quick Open](apps/terminal/src/browser/quick.rs) filters paths across the workspace with Ctrl+P from any folder. It reports partial scans, rechecks file identity and exclusions on open, and returns to the prior folder selection. Formatting, Clippy, offline build, 75 unit tests, five CLI tests and the PTY suite passed.

- [x] [Keyboard help](apps/terminal/src/help.rs) opens with ? outside prompts. Browse grouped shortcuts for the current reader, folder, pins or calls. Escape returns to the previous selection. Verified with 71 unit tests, five CLI tests, the bounded pseudo-terminal suite, offline build, formatting and Clippy.

- [x] [Reload from disk](apps/terminal/src/viewer/reload.rs) with r rechecks a direct file, folder entry or pin. In-place changes rebuild the reader at the nearest physical line. Replaced files require reopening. Failed reloads preserve the prior snapshot. Verified with 67 unit tests, five CLI tests and a pseudo-terminal run covering reload, unread output on exit and stalled child cleanup. Formatting, offline build and Clippy passed.

- [x] [Folder and pin filtering](apps/terminal/src/browser/filter.rs) uses `/` to narrow the current listing by name or pinned path. Escape restores selection. Opening rechecks access. Queries are capped at 256 UTF-8 bytes and use lowercase matching without normalization. Verified 63 unit tests, five CLI tests and [Unix pseudo-terminal workflows](apps/terminal/tests/terminal.py).

- [x] [Function context](apps/terminal/src/viewer/callers.rs) opens with `i` on an indexed function. Inspect the signature, line range and resolved incoming, outgoing and recursive calls in the same file. Enter jumps to a site and `u` returns. Verified 59 Rust unit tests, five CLI tests and the [Unix pseudo-terminal suite](apps/terminal/tests/terminal.py), including resize, cancellation and return.

- [x] [In-file symbol picker](apps/terminal/src/viewer/picker.rs) opens with `@`. Filter indexed names, distinguish duplicates by line, jump through folds and return with `u`. Escape preserves search and position. Verified 54 Rust unit tests, 5 CLI tests and [Unix pseudo-terminal workflows](apps/terminal/tests/terminal.py), including narrow layouts and cancellation. Limited to indexed declarations and a 256-byte filter.

- [x] [Terminal syntax colors](apps/terminal/src/language/highlight.rs) for interactive JavaScript, TypeScript and Python. Search and selection take priority. Nonempty `NO_COLOR` disables foreground colors. Over-budget queries fall back to plain source. Verified 48 unit tests, 5 CLI tests and [Unix pseudo-terminal workflows](apps/terminal/tests/terminal.py), including clipping, control escaping and terminal restoration.

- [x] [Go to line](apps/terminal/src/viewer/line_prompt.rs) accepts a colon followed by a one-based line number. Enter reveals the destination and u returns. All 49 Rust tests and eleven pseudo-terminal scenarios passed.

- [x] [Session pins](apps/terminal/README.md#session-pins) keep up to 64 file references while browsing. Use p to pin and P to list. Opening a pin rechecks file identity and exclusions. All 44 Rust tests and ten pseudo-terminal scenarios passed.

- [x] [Incoming callers](apps/terminal/src/viewer/callers.rs) lists resolved same-file calls from recognized top-level functions with c. Select a site to jump and use u to return. All 37 Rust tests and nine pseudo-terminal scenarios passed.

- [x] [Python reading](apps/terminal/README.md#reading-javascript-typescript-and-python) covers top-level functions in .py and .pyi files, four levels and manual folds. Direct definition jumps are limited to unambiguous supported calls. All 32 Rust tests and eight pseudo-terminal scenarios passed.

- [x] [Read-only terminal client](apps/terminal/README.md) opens a file using the same Rust text checks as the desktop. Scroll, pan and search on Unix or print numbered source with `--plain`. A macOS pseudo-terminal verified resizing, control escaping and restoration after quit, interrupt and termination.
- [x] The [desktop journey](apps/desktop/tests/reader-journey.test.mjs) follows definitions, changes reading levels and returns to the original call sites in the [shared fixture](tests/fixtures/reader/session.ts). The [terminal journey](apps/terminal/tests/terminal.py) now exercises the same fixture interactively and verifies terminal restoration and unchanged source.
- [x] Unix terminal supports four reading levels, top-level JS and TS function jumps and return from unique direct local calls. Malformed and oversized files fall back to source. All 16 Rust tests and four pseudo-terminal scenarios passed.
- [x] [Interactive Unix folder browsing](apps/terminal/README.md#browsing-a-folder) respects local ignore rules and restores the selection after reading a file. All 22 terminal Rust tests and five pseudo-terminal scenarios passed. Listings are bounded snapshots.
- [x] [Manual terminal folds](apps/terminal/README.md#manual-folds) toggle with f on recognized top-level functions. Search and jumps reveal the destination. All 27 Rust tests and six pseudo-terminal scenarios passed.

## HTML prototype 01

These checks refer only to [index.html](index.html). The sample TypeScript snippets and commentary are authored fixtures. The current styling is superseded by the design decisions below.

- [x] Workbench, Reader and Trace layouts
- [x] Sample file navigation, overview, search, command palette and history
- [x] Four density levels, folding and four block styles
- [x] Sample call tree, linked source, explanations, concerns and simulated analysis
- [x] Live palette, fonts, contrast, theme sharing and browser preferences

Evidence from the first browser pass includes keyboard navigation, exact symbol search, theme persistence and responsive layout checks from 360 to 1440 pixels. No real repository loading, editing, model inference or Git actions exist in this prototype.

## Rich response study

- [x] [Three SVG flow diagrams](prototypes/diagrams/index.html) with branch filtering, keyboard-accessible node details, small-screen layouts and a simulated progressive response

The flow design is [approved for Glimpse](docs/INTELLIGENCE.md#interactive-diagrams--approved-response-design). This offline study uses authored flow data and layout coordinates. Live model streaming, automatic layout and Tauri integration remain unverified.

## Editor prototype 02

[Open the editor](prototypes/editor/index.html) · [Rebuild and verify](prototypes/editor/README.md)

- [x] CodeMirror 6 in a browser with five editable sample files, TypeScript highlighting, four density levels, real folding, undo and redo
- [x] Summary to source, contextual preview, two simulated edits and changes retained across sample file switches
- [x] Approved diagrams with selected node jumps and return navigation, three themes and configurable placement
- [x] Tested the reveal-before-delete case, exact source restoration and sample export with Playwright Chromium and WebKit

The prototype has no live model, native shell or workspace access. Edits are in memory. Large files, IME, accessibility and additional hidden-edit paths remain to be tested.

## Product backlog

Unchecked items may have partial implementations in the previews above. Checkmarks describe the stated scope and do not imply a published release.

### Reading and design

- [ ] Desktop and terminal clients, shared reading state and terminal fallbacks
Selected symbol — [Silver Folio](brand/silver-folio.svg), unchanged from study 01.

- [ ] Midnight theme, established themes and theme studio with editable semantic colors and typography
- [ ] Adaptive, borderless workspace with hidden explorer and AI sidebar, quiet breadcrumbs, line numbers, minimal status and tabs when needed
- [ ] File and repository loading, syntax highlighting, search, command palette and local structural index
- [ ] Semantic zoom through outline, signatures, summaries, intelligent truncation and source, preserving position
- [ ] Structural and AI-assisted sections, four block presentations and adjustable granularity
- [ ] Configurable reading profiles, independent toggles, contextual folding and isolation
- [x] Desktop preview for supported symbols and direct workspace imports — [definition jumps](apps/desktop/tests/import-reference.test.mjs), [inline previews](apps/desktop/tests/import-tooltip.test.mjs), [split views](apps/desktop/tests/reference-split.test.mjs), [dependency map](apps/desktop/tests/dependencies.test.mjs), reference highlighting and back navigation
- [ ] Persistent notes, bookmarks, stale anchor detection and export

### Customization and personalization — interview 09 complete

Start with polished defaults. Offer a searchable visual settings page with live previews, keyboard navigation and advanced configuration underneath. Choose the underlying file format during architecture planning.

- [ ] Light, dark and system appearance with independent themes, surface transparency where supported, contrast, selection, borders, density and motion controls
- [ ] Independent syntax colors and styles for functions, variables, classes, parameters, properties, keywords, operators, strings, numbers, comments, types, constants, punctuation, imports and diagnostics
- [ ] Separate color controls for explanations, suggestions, generated edits, strengths, concerns, agent activity, diagrams, highlights, diff states, conflicts, branches, blame and reviews
- [ ] Build themes from scratch, duplicate existing themes, derive palettes from colors or images and import compatible terminal and editor themes
- [ ] Preview changes on actual code, undo, redo, reset individual properties, flag contrast issues, copy, paste, import, export and share community themes
- [ ] Independent editor, interface, response, terminal and Markdown fonts and sizes within host capabilities. Adjust weight, line height, spacing, ligatures, syntax italics, fallbacks, reading width and per-language tab width.
- [ ] Hide, resize and move panels across sides and desktop windows. Name, save and restore layouts by activity.
- [ ] Portable, shareable profiles with global, profile, workspace and language settings. Inspect the source of each effective preference and override locally.
- [ ] Remappable contextual shortcuts, multi-key sequences, conflict detection, searchable commands, conventional defaults, VS Code and optional Vim presets, custom commands, chaining, recordable macros and keymap import and export
- [ ] Reusable intelligence presets for depth, technical level, commentary, delay, automatic explanations, analysis scope, response length, visualizations, context and instructions
- [ ] Agent permissions, daily, monthly and per-task API budgets, retention and explicit provider choices per capability
- [ ] Configuration import and export plus optional private Git synchronization under user control. No Glimpse account required. Keep secrets in OS secure storage and outside portable settings.
- [ ] Reduced motion, high contrast, color-vision support, adjustable focus dimming, keyboard-only navigation, screen readers and text scaling
- [ ] Cursor appearance, distraction-free mode and reading width

### Editing essentials

- [ ] Integrate CodeMirror 6 into Tauri 2 and test supported desktop WebViews
- [ ] Import compatible VS Code themes, keybindings and snippets. Evaluate compatible language tools separately.
- [ ] Per-workspace reading modes and optional modal controls
- [ ] Reveal affected source before editing across folds, preserve unrelated folds and make hidden deletions visible
- [ ] Undo and redo, find and replace, multiple cursors and selections
- [ ] Indentation, bracket matching, smart pairs, toggle comments, move and duplicate lines
- [ ] Language servers, completion, definitions, references, diagnostics, rename and code actions
- [ ] Configurable format on save, manual and automatic saving, crash recovery and local revision history independent of Git
- [ ] External change detection and conflict resolution without silent overwrites

### Workspace

- [ ] Multiple live editable tabs, preview tabs and independently editable splits
- [ ] Multiple repositories, workspace preferences and session restoration
- [ ] Rename files, desktop windows and drag-and-drop organization
- [ ] Optional integrated terminal

### Intelligence and agent supervision

- [ ] Background preparation with budgets, cache invalidation, complete block context and visible limits on partial analysis
- [ ] Immediate local parsing without model inference and configurable delayed AI refresh, distinguishing current behavior, edits and potential consequences
- [ ] Quiet summaries, expandable strengths, trade-offs, evidence, concepts and severity-based concerns
- [ ] Shared conversations across sidebar, inline threads, floating commands and an optional full-screen workspace. Validate the full-screen experience in a prototype.
- [ ] Concise default responses, automatic format selection and manual text, table, diagram or interactive views
- [ ] Linked sources, images, explorable architecture maps, visual walkthroughs, isolated executable previews, specialized tools and accessible terminal alternatives
- [ ] Per-workspace and per-conversation permissions for read-only work, edit proposals, scoped changes and autonomous tasks
- [ ] Single agent by default. Support any requested team size without a fixed product cap. Queue excess work within provider limits, available resources and user budgets. Test 3, 6 and 10 agents.
- [ ] Independent and coordinated agents with configurable roles, tools, prompts, permissions and task assignments
- [ ] Automatic context selection, manual attachments, inspectable outgoing context, project knowledge, exclusions and privacy controls
- [ ] Searchable repository history, branches, checkpoints, session restoration and temporary private sessions
- [ ] Independently configurable autocomplete, selection edits, suggestion review and multi-file agents
- [ ] Unified, side-by-side, inline and purpose-grouped semantic review with scoped accept and reject actions
- [ ] Initial providers use eligible connected subscriptions and explicitly budgeted API access. Show provider capabilities and usage limits. Track shared spend across agents.

The table below tracks additional provider options. See the desktop preview for the tested OpenCode Go CLI route.

| Candidate | Integration to investigate | Live verification |
| --- | --- | --- |
| ChatGPT / Codex | [Optional ChatGPT plan permission for eligible requests](https://developers.openai.com/siwc/token-sharing-open-source) | Pending |
| OpenCode | [Local ACP process](https://opencode.ai/docs/acp/) with the user's [configured providers](https://opencode.ai/docs/providers/) | Pending |
| Claude | [Anthropic API key or supported cloud provider](https://code.claude.com/docs/en/legal-and-compliance). No embedded Claude.ai plan login | Pending |

### Git and hosting — interview 08 complete

Git lives exclusively in Glimpse. Core Git workflows must work with any host or an entirely local repository. Build GitHub integration first so routine GitHub work can happen inside Glimpse. Leave room for GitLab, Bitbucket, Codeberg, Gitea, Forgejo and self-hosted services.

Draw on LazyGit for keyboard control, GitHub Desktop for simplicity, GitKraken for history, tuicr for focused review and GitButler for parallel changes. Keep the default editor quiet.

#### Essential Git workflows

- [ ] Sidebar, dedicated workspace, bottom panel and contextual editor controls
- [ ] Changed files, staged and unstaged views, unified and split diffs
- [ ] Stage by line or logical block and safely discard selected changes
- [ ] Manual commit composer, optional staged-change message suggestions and editable grouping into separate commits
- [ ] Fetch, pull, separate push, optional commit-and-push and guided preview of destination, commits and changes
- [ ] Stronger confirmations for protected branches, force pushes and unexpected remote changes. Agent pushes off by default.
- [ ] Create, switch and delete branches, browse the interactive commit graph, associate branches with tasks and conversations, isolate agents in worktrees
- [ ] Manage stashes, inspect blame and navigate line, file and function history
- [ ] Three-way conflict editor, conflict explanations, optional proposed resolutions and semantic grouping where supported. User accepts generated resolutions explicitly.
- [ ] Explain commits and repository history with links to supporting diffs, issues and review discussions

#### Safety and recovery

- [ ] Preview resets and rebases, explain commands, distinguish local and remote effects and retain an inspectable operation history
- [ ] Create local checkpoints before destructive operations and support visual undo, discarded edit recovery and deleted branch restoration where recoverable
- [ ] Warn about potential sensitive files before committing

#### GitHub essentials

- [ ] Authenticate, browse, clone and create repositories
- [ ] Create, review, comment inline, approve, request changes and merge pull requests
- [ ] View CI checks, inspect failed workflow logs and manage issues

#### Subsequent milestones

- [ ] Secondary — tags, releases, cherry-picking, interactive rebase, reflog recovery, GitHub Actions management and notifications
- [ ] Later — submodules, Git LFS, discussions, project boards and repository administration

### Secondary and later

- [ ] Deferred — local model inference and automatic model routing
- [ ] Secondary — snippets, macros and project-wide refactoring
- [ ] Later — debugger and collaborative editing
- [ ] Extensibility — MCP servers, ACP, custom tools, skills, project instructions, prompts, user-defined agents, provider features and community extensions
- [ ] Open-source release preparation — select license, document setup, tests and contribution workflow

## Decisions still open

- [ ] Compare editing across folds with expand-function, expand-section and edit-visible-only preferences. Keep automatic affected-source reveal as the default.
- [ ] Determine how much Vim compatibility users need before committing to full emulation
- [ ] Choose the wordmark and prepare native app icon assets using Silver Folio
