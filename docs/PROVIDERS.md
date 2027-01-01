# Review AI access

> **Earlier design.** This describes plans or features from before the [simpler desktop app](../apps/desktop/README.md). It is kept for reference.

**The initial review is local.** Open **Review AI access** for a supported block in a workspace file to see its line range, UTF-8 size with LF line endings and the direct subscription options in this build. Opening the review grants no permissions, connects no accounts and sends no source to a provider.

- **ChatGPT · Disabled** — No direct ChatGPT connection is available.
- **OpenCode Go · Manual approval required** — Each send needs separate approval, including when a session is connected.
- **Claude and OpenCode ACP · Unsupported** — Glimpse has no direct subscription route through these options.
- **Unable to verify AI access** — The local check failed or returned an unexpected result. Access stays blocked.

## Connect OpenCode Go

Open **Reading → Connections → OpenCode Go** to manage a session without opening source. You can also connect from Context when reviewing a block.

- **Local CLI** uses an existing OpenCode sign-in on supported Unix systems. Choose this route only if you trust the installed client. Glimpse checks the local executable when connecting. The first approved request verifies model access. The client may retain an archived session containing the submitted selection and answer. Disconnecting leaves the OpenCode sign-in and any archived history intact.
- **Console API** uses a Console key for this Glimpse session. The catalog and usage checks below apply to this route.

Both routes target Qwen3.8 Flash on OpenCode Go. Review the workspace billing policy before sending. OpenCode controls usage and may charge for overflow when Use balance is enabled.

1. Open a saved file from a workspace in the desktop app. Select a supported block and choose **F8 → Review AI access → OpenCode Go · Connect or review**.
2. For **Local CLI**, review transcript retention and billing, then choose **Connect local CLI**. For **Console API**, enter an [OpenCode Console key](https://opencode.ai/docs/console/api/) authorized to list and request models in your workspace. Review [Use balance](https://opencode.ai/docs/console/go/#usage-beyond-limits). OpenCode can charge your balance beyond the included allowance. Acknowledge billing and choose **Connect**. Glimpse checks the catalog and usage without sending code. The session keeps the key in memory.
3. Review every line, including folded text. Confirm workspace permission, privacy and regional requirements for this selection. **Send selection** sends the source, instructions, response schema, request ID, revision and UTF-16 offsets to Qwen3.8 Flash through OpenCode. Glimpse adds no filenames or paths. The source may contain them.
4. Follow line links to check the explanation. Validation checks the cited ranges, not the truth of the claims. **Cancel** suppresses later results but cannot recall submitted data or charges. Review and approve again before retrying. Glimpse never changes providers on quota errors.
5. **Check session** reads local state. Closing the review leaves an established session connected. **Disconnect** ends it in Glimpse without revoking the Console key at OpenCode. Exit the app to clear the in-memory session.

The [native commands](../apps/desktop/src-tauri/README.md#opencode-go-session-and-reviewed-selections) and browser workflows have synthetic test coverage. On macOS, the opt-in native test received and validated a live CLI response for a synthetic doubling function using OpenCode 2.6.7. One request timed out before a shorter prompt succeeded in 90 seconds. This verifies one account and model. Console key access and billing outcomes remain unverified.

## Disk status

After workspace verification, a clean editor shows **Checking disk…** while Glimpse [compares the active file](../apps/desktop/src-tauri/src/files/disk/status.rs) with the version last opened or saved. The result is **Disk matches save**, **Changed on disk**, **File replaced**, **File missing** or **Disk unverified**. With **Unsaved changes**, the review skips this check. The prompt always uses the reviewed editor selection.

The review [shares disk checks with recovery](../apps/desktop/src/recovery/useDiskStatus.ts). Refocusing Glimpse refreshes the status. Choosing **Dismiss** on the recovery notice clears the result to **Disk unverified** until the next check. Closing the review leaves an independent manual or automatic check running.

## Manual handoff

Open **Review AI access → Review source → Preview AI prompt**. The [manual handoff](../apps/desktop/src/intelligence/ManualHandoff.tsx) appears only after the [workspace check](../apps/desktop/src/intelligence/AccessReview.tsx) succeeds and the selection has no source warnings.

1. Review the code, instructions and offsets. Check **I have permission to share this code.** Then choose **Copy prompt**. [Copying](../apps/desktop/src/intelligence/CopyPrompt.tsx) rechecks the workspace and puts the entire prompt, including source, on the system clipboard. Clipboard history or sync may retain it.
2. If the preview folds, use **Review copied prompt** to reopen it. You decide whether to paste into a trusted tool. Its privacy and billing terms apply. Glimpse never connects to that tool or reads the clipboard for you.
3. In **Paste JSON response**, paste the reply and press **Cmd+Enter** or **Ctrl+Enter**, or choose **Check response**. Glimpse [checks the target and citations locally](../apps/desktop/src/intelligence/handoffResponse.ts). Verify the claims against the code.

## Local safeguard before request preparation

[Editor warnings](../apps/desktop/src/editor/sourceWarnings.ts) hide manual prompt preview and copying for the entire flagged block. The [native guard](../apps/desktop/src-tauri/src/providers/source_guard.rs) independently rejects flagged selections before ChatGPT or Go request serialization. Neither path automatically redacts source. [Context preview omissions](../apps/desktop/src/editor/contextOmissions.ts) affect that separate copy only.

Both checks recognize embedded private-key headers and quoted assignments to `password`, `apiKey`, `accessToken`, `refreshToken` and `clientSecret`. Names are case insensitive. Compound names also allow an underscore or hyphen between words. The header names `Authorization`, `Proxy-Authorization` and `X-API-Key` require the exact hyphens shown.

- After `:` or `=`, the opening quote can follow spaces, tabs and blank lines. Comments or code interrupt the match. Native selections require LF line endings.
- Single quotes, double quotes and backticks must close on the opening line. **Three matching opening quotes or backticks always block the assignment**, even for an empty, closed or reference-only value.
- For ordinary closed values, only ASCII space, tab, CR and LF count as padding. Empty values and standalone references such as `$NAME`, `$settings.token` and `${settings.token}` are exempt. Braced paths require simple ASCII identifiers separated by dots. Invisible padding such as U+FEFF or U+0085, a `Bearer` or `Basic` prefix, or mixed text such as `fixture-${suffix}` blocks the exemption.

Review the exact source before sharing. These checks can flag examples in comments and miss indirect assignments, unfamiliar syntax or generic `token` and `secret` fields. A private-key header warning identifies the header line only. Omitting that line can leave the key body in a context copy.

## Visible evidence for both providers

The [shared prompt](../apps/desktop/src-tauri/src/providers/schema.rs) requires visible claim prose and a span of code that directly supports each claim. Anchor the citation on the first line within the span that contains meaningful code. A closing brace padded with zero-width spaces cannot anchor a claim. Any combination of whitespace, structural delimiters, control characters and Unicode default ignorable characters alone is insufficient.

Each behavior, strength and tradeoff must include at least one Unicode letter or number outside `Default_Ignorable_Code_Point`. Punctuation, symbols, operators, emoji and invisible filler alone cannot satisfy this prose check. A single qualifying character passes this minimum, so the check cannot guarantee a useful explanation.

Cited code has a separate visibility rule. Multilingual identifiers, operators and emoji sequences can provide visible evidence even without letters or numbers. Count all original UTF-16 code units when measuring offsets, including invisible characters and line breaks. Neither builder strips characters from the reviewed source.

The Rust envelope parsers return original candidate text. After matching the request ID, revision and selection bounds, [ReviewedSelection](../apps/desktop/src-tauri/src/reviewed_selection.rs) must call [`providers::valid_evidence(candidate, source, from)`](../apps/desktop/src-tauri/src/providers/evidence.rs) with the reviewed source and its absolute start. A failed evidence check maps to `WrongCandidate`. The helper returns only a boolean and never rewrites the answer.

The native check requires exactly the target fields, one behavior claim and arrays of up to three strengths and three tradeoffs each. Each claim has only `text`, `from` and `to`. It rejects duplicate JSON keys, invisible prose, control and bidirectional formatting characters in prose, and repeated claims after normalizing whitespace and a final period. Limits are 8,192 UTF-16 units per candidate and 240 per claim text. Every half-open span must lie within the selection, preserve surrogate pairs and contain meaningful characters.

The [frontend validator](../apps/desktop/src/intelligence/explanation.ts) remains authoritative for display and computes the first meaningful citation offset and line. Neither check can establish semantic relevance, detect every paraphrase or guarantee the narrowest supporting span. Native offsets require unsigned integer JSON tokens, so decimal or exponent notation can fail even when JavaScript reads an integer.

Run `cargo test --locked --offline --lib providers::tests::evidence` from `apps/desktop/src-tauri` for the synthetic fixture and boundary cases.

## Supported paths

| Provider | First-party support | Glimpse decision |
| --- | --- | --- |
| ChatGPT | OpenAI documents [optional plan permission for open-source and locally hosted apps](https://developers.openai.com/siwc/token-sharing-open-source). Paid or remotely hosted distribution requires separate review. [Account and workspace rules](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites) distinguish supported open-source tools, available across ChatGPT plans, from commercial integrations. | Direct Responses remains offline. [Direct subscription versus Codex](CHATGPT-CONNECTION.md) explains why Codex cannot guarantee included usage and tool-free access to only the reviewed code. |
| Claude | [Anthropic’s terms and credential rules](https://code.claude.com/docs/en/legal-and-compliance) direct app developers to a user API key or supported cloud provider such as Bedrock or Foundry. End users can separately sign in to unmodified Claude Code under Anthropic’s conditions, including retaining its authentication options. | No embedded Claude.ai login, forwarding subscription credentials or running Claude Code. API and cloud usage would need separate spending controls. |
| OpenCode ACP | [ACP](https://opencode.ai/docs/acp/) runs `opencode acp` as a local child over JSON-RPC on stdin/stdout and loads directory configuration. [Provider setup](https://opencode.ai/docs/providers/) includes ChatGPT sign-in and API keys. | ACP identifies a transport. A successful login cannot guarantee the upstream destination or included billing. Glimpse does not start OpenCode or use its configuration. |
| OpenCode Go | [Go](https://opencode.ai/docs/console/go/) supports a direct subscription route with shared usage limits and optional paid overflow. | [Go route decision](OPENCODE-GO.md). Explicitly reviewed selections use the native Messages client. |
| OpenCode free models | The [official inference API](https://opencode.ai/docs/console/api/inference/) restricts free chat models to OpenCode. Other clients receive HTTP 403 even with an API key. | No direct access or automatic fallback when Go is unavailable. Pinning a [limited-time free model](https://opencode.ai/docs/console/models/#free-models) cannot lock its price. |

**ChatGPT billing controls reviewed 2026-12-29.** [OpenAI’s usage settings](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites) document a weekly app limit below 100% that prevents personal Go, Plus and Pro app credit use. At 100%, personal credit use still requires a separate opt-in. Business Standard and Premium depend on workspace limits and permissions. Usage-based Business members use credits only. The [direct preview](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) documents no per-request included-only switch. Glimpse has no verified read of the effective controls on this route. Keep dispatch disabled and billing unknown until it can establish that credit use is prevented.

## OpenCode Go eligibility

`Provider::OpenCodeGo` maps to `Capability::GoPlanPreview`. The [Go policy](../apps/desktop/src-tauri/src/providers/go/mod.rs) defaults to disabled. Only its `SelectionOnly` mode checks Go eligibility. ChatGPT’s `ChatGptSelectionOnly` rejects Go even with a fully eligible ChatGPT grant.

The [usage parser](../apps/desktop/src-tauri/src/providers/go/usage.rs) checks rolling, weekly and monthly meters. It accepts ISO timestamps with UTC or numeric offsets. Evidence expires at reset or after 60 seconds, whichever comes first. The desktop refreshes metadata before each send. A reported exhausted meter can still allow provider-managed use. An HTTP 429 stops the action. A 401 or 403 ends the session. Catalog visibility alone cannot prove inference permission.

**Billing policy.** The native adapter accepts an explicit `ProviderManaged` policy after disclosure. The budget investigation below describes the earlier approach. [Decision 05a](../DECISIONS.md#05a--provider-managed-subscription-billing) replaces that requirement for the planned connection. Users manage overages through OpenCode.

**Go billing controls reviewed 2026-12-29.** [Use balance](https://opencode.ai/docs/console/go/#usage-beyond-limits) permits paid overflow on individual Go and Go Plus and starts enabled on Go Teams. The original policy required it off. [Console budgets](https://opencode.ai/docs/console/budgets/) also document a server-side zero-dollar cap. Included Go usage is exempt and paid Go overage counts. An enforced zero cap covering the requesting principal and model therefore blocks that spending. For individual Go and Go Plus, [usage](https://opencode.ai/docs/console/go/#usage) covers the subscriber’s personal key or a service account key. Teams covers members’ personal keys.

The [budget policies API](https://opencode.ai/docs/console/api/budget-policies/) describes a conservative sufficient scope for a zero cap. Look for a workspace audience, combined scope, budget rule with `limitDollars: 0`, all-spend selector `{}` and no expiry. Listing needs `budgets:read` on an authorized service account or owner/admin key. A regular member cannot list policies. Changes can take up to a minute to reach enforcement. Checks occur at request start. A saved rule, usage snapshot or post-request cost alone cannot establish current enforcement. Glimpse has no live control verification. A budget lookup is unnecessary for provider-managed billing.

### Go model availability

OpenCode documents [inference model lists](https://opencode.ai/docs/console/api/models/#inference-model-lists) for `GET /inference/go/v1/models`. The public list and workspace-filtered list share the same shape. The [offline parser](../apps/desktop/src-tauri/src/providers/go/catalog.rs) can confirm catalog membership only. A future caller must establish that the response came from the Go route under the same authorization as the usage evidence. A public listing cannot establish workspace availability. Models → Read and Models → Request are separate permissions.

Glimpse requires HTTP 200, a JSON list envelope with unique keys, at most 256 KiB and at most 128 entries. Exactly one entry must match [Qwen3.8 Flash](https://opencode.ai/docs/console/models/) by name and exact ID `qwen3.8-flash`, with chat type, zero retention and the [Go Messages route](https://opencode.ai/docs/console/harnesses/) and SDK. Duplicate IDs, conflicting target names and missing routing metadata block the check.

These are conservative local acceptance rules. OpenCode shows a trimmed example, not a complete Go Qwen entry. Glimpse requires the example owner `opencode`, boolean Go flags and a non-null `monthly_usage` field. It does not interpret that field or validate unrelated metadata. A reduced catalog during a metadata outage or a different field representation can fail validation. Listing a model proves neither plan coverage nor privacy approval nor protection against paid overflow.

The [Go gate](../apps/desktop/src-tauri/src/go_gate.rs) checks `Current.catalog` through `Session::catalog_current` at preparation, authorization and acceptance. After the policy checks pass, missing, foreign, future-dated or expired evidence returns `Error::CatalogUnavailable`. A refresh can replace the catalog within the original active authorization generation. The catalog expires independently of usage at 60 seconds.

Capture the session handle before collecting the catalog. Call `SessionId::parse_catalog(&self, http_status: u16, body: &[u8], observed_at_ms: u64) -> Option<BoundCatalog>` with the original observation time in Unix milliseconds. Clear previous evidence on failure. The parser cannot invalidate a copy the caller retains.

**Local privacy and region restrictions.** On every parse, including a refresh in the same session, Glimpse requires the exact `qwen3.8-flash` entry to declare `training: false`, `limited_regions: false` and `zdr: true` under `go`. A missing, nonboolean or opposite value rejects the catalog. Other models may have different boolean values. This conservative subset excludes region-limited models even where access might be allowed. The [Go privacy information](https://opencode.ai/docs/console/go/#privacy) and these flags alone cannot establish workspace privacy approval or regional eligibility.

Run `cargo test --locked --offline --lib providers::tests::go::catalog` from `apps/desktop/src-tauri` for synthetic coverage.

### Account and authorization binding

[Console keys](https://opencode.ai/docs/console/api/) act for a member or service account in one workspace. The [Go usage endpoint](https://opencode.ai/docs/console/go/#usage) uses the same key as inference. Its documented meters contain no account or authorization generation. Identical meter values cannot establish a common origin.

The [Go gate](../apps/desktop/src-tauri/src/go_gate.rs) binds the reviewed selection, prepared body, workspace consent lease and original session generation in `Pending`. [Session checks](../apps/desktop/src-tauri/src/providers/go/session.rs) allow fresh evidence within that generation. A new grant or account cannot revive an old request.

Live use requires verified account, workspace, coverage, privacy and billing disclosure. Start a new session on each authorization or account change, revoke it on disconnect and discard stale evidence on refresh failure. The gate cannot detect unreported changes.

Run `cargo test --locked --offline --lib go_gate::tests` and `cargo test --locked --offline --lib providers::tests::go::session` from `apps/desktop/src-tauri` for the synthetic regressions.

## Go Messages transport

The [desktop worker](../apps/desktop/src-tauri/src/go_request.rs) creates a short-lived client bound to the active session and reviewed request.

`Pending::authorize` rechecks eligibility and the selection before yielding a one-shot `Dispatch`. Only `Dispatch::send` invokes the [private adapter](../apps/desktop/src-tauri/src/providers/go/transport.rs) with the original session and body. The worker rechecks workspace and file state before dispatch and again before `Reply::accept` validates the pending request, billing, target and evidence.

The [HTTP client](../apps/desktop/src-tauri/src/providers/go/transport/http.rs) posts only to the [Go Messages endpoint](https://opencode.ai/docs/console/harnesses/). It disables redirects, retries, proxies and decompression. Only HTTP 200 with a nonempty body up to 64 KiB passes. Cancellation discards the result but cannot recall a sent request or guarantee unused allowance.

Run `cargo test --locked --offline --lib providers::go::transport` from `apps/desktop/src-tauri`. Tests construct requests and inject synthetic responses. They do not perform network I/O, verify provider admission or exercise billing.

## OpenCode Go request body

[`providers::go::prepare_body(&Selection) -> Option<String>`](../apps/desktop/src-tauri/src/providers/go/request.rs) returns `None` when [selection validation](../apps/desktop/src-tauri/src/providers/selection.rs) fails. Otherwise it produces private JSON in memory. Use `Pending::prepare` to enforce the policy and retain the reviewed selection. The helper creates no client or headers and sends nothing.

OpenCode lists [`qwen3.8-flash`](https://opencode.ai/docs/console/models/) on the [Messages route](https://opencode.ai/docs/console/harnesses/) and [requires `max_tokens`](https://opencode.ai/docs/console/api/inference/). Glimpse sets a local output ceiling of 2,048 tokens and `stream: false`. The [native Messages format](https://platform.claude.com/docs/en/api/messages/create) puts instructions in top-level `system`. The only user message contains the exact selection, without wrappers, file paths added by Glimpse or neighboring context.

The system prompt treats source as untrusted, pins `requestId`, `revision`, `from` and `to`, and includes the [explanation schema and evidence rules](../apps/desktop/src-tauri/src/providers/schema.rs). No tools or provider-specific schema extensions are requested. Instructions alone cannot guarantee compliance. Reject truncated answers and validate the returned target and absolute UTF-16 evidence spans before display. The focused synthetic test filter is `providers::tests::go::request`.

## OpenCode Go response parsing

[`go::parse_message(http_status, body)`](../apps/desktop/src-tauri/src/providers/go/message.rs) accepts a complete nonstreaming response in memory. OpenCode lists [Qwen3.8 Flash](https://opencode.ai/docs/console/models/) under [Anthropic Messages](https://opencode.ai/docs/console/api/inference/). Glimpse accepts a narrow subset of the [native message envelope](https://platform.claude.com/docs/en/api/messages/create).

- Require HTTP 200, a message ID, `type: "message"`, assistant role, exact model `qwen3.8-flash`, [`stop_reason: "end_turn"`](https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons), null `stop_sequence` and exactly one text block. Reject refusals, tools including reported server tool use, thinking blocks, extra blocks, unknown envelope fields and partial or streamed data.
- The [billing check](../apps/desktop/src-tauri/src/providers/go/billing.rs) requires positive input and output counts. Subscription reports require zero cost and a positive allowance. Balance reports require a nonnegative finite cost and no allowance. This validates [billing metadata](https://opencode.ai/docs/console/api/inference/#cost) after completion. It grants no permission to send another request.
- Glimpse limits the envelope to 64 KiB and the decoded text to 8,192 UTF-16 units. Both must be single JSON objects without duplicate keys. Only the original candidate text is returned. Before display, a caller must still check cancellation, consent, current selection and [explanation evidence](../apps/desktop/src/intelligence/explanation.ts).

**Compatibility gaps.** The references do not show a full Go Qwen3.8 Flash response or a distinct Teams billing label. Glimpse does not infer aliases or accept undocumented labels. Positive allowance, plain decimal zero, strict field allowlists and the size limits are conservative local restrictions. Valid responses with rounded-zero allowance, extra native metadata or different model identifiers may be rejected. Synthetic tests exercise this contract with `cargo test --locked --offline --lib providers::tests::go::message` from `apps/desktop/src-tauri`.

## ChatGPT offline request preparation

The [selection policy](../apps/desktop/src-tauri/src/providers/policy.rs) requires explicit opt-in, [workspace consent](INTELLIGENCE.md#access-and-spending), a verified identity, separate plan permission, current eligibility and guaranteed included billing. Unknown, revoked, ineligible or exhausted access blocks the request. There is no fallback to API keys, credits, another model or another provider.

Only a successful `Policy::preflight_selection` produces a `ResponsesRequirements` value. Its constructor is private. [`prepare(model, catalog, selection)`](../apps/desktop/src-tauri/src/providers/request.rs) consumes it once, including on failure. The result exposes only a fixed method, URL and JSON body in memory. The local review never calls this builder. There is no credential field, transport or execution path.

- **Model.** Glimpse currently accepts only `gpt-6.1-sol`, the example in OpenAI’s [direct request guide](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference). Its [model page](https://developers.openai.com/api/docs/models/gpt-6.1-sol) lists streaming and Structured Outputs. The selected slug must occur exactly once in the supplied account catalog with `visibility: "list"`. Missing, hidden, duplicate or unreviewed choices fail.
- **Selection.** The [input checks](../apps/desktop/src-tauri/src/providers/selection.rs) require one complete, nonblank LF-normalized block with no NUL, at most 128 KiB of UTF-8 and 128,000 UTF-16 code units. The half-open span must match its UTF-16 length. Revision and offsets must be nonnegative JavaScript safe integers. The first line must be positive and possible at that offset. The request ID must match the [editor’s four decimal u32 values](../apps/desktop/src/intelligence/useExplanation.ts) joined by hyphens. Invalid input is rejected without truncation.
- **Disclosure boundary.** The selection is the only user message. Instructions are fixed. The [strict response schema](../apps/desktop/src-tauri/src/providers/schema.rs) pins `requestId`, `revision`, `from` and `to` to the target. First line and completeness stay local. Glimpse adds no file paths, workspace identifiers, metadata, prior messages, attachments or tools. Anything written inside the selected code remains in the body. Treat the body as private source and never log it.
- **Evidence.** The schema requires one behavior claim and up to three strengths and three tradeoffs. Each claim has text and absolute UTF-16 evidence offsets. The [editor validator](../apps/desktop/src/intelligence/explanation.ts) remains necessary for the 8,192-unit response cap, 240-unit claim cap, control characters, duplicate insights, ordered nonblank spans, surrogate boundaries and exact target match.

## Offline response parsing

The [Responses stream parser](../apps/desktop/src-tauri/src/providers/stream/mod.rs) accepts bytes in memory. It has no transport, account access or UI. OpenAI’s [direct inference guide](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) warns that usage failures can arrive after generation starts. The [streaming guide](https://developers.openai.com/api/docs/guides/streaming-responses) distinguishes a finished text part from a completed response. Glimpse never exposes intermediate text.

1. Use a fresh `ResponseStream::default()` for each request. Feed consecutive byte slices to `push`. It returns only success or a local error. On interruption, cancellation, revoked consent or a stale target, call `cancel()` or drop the parser. Cancellation and parse errors permanently discard the candidate.
2. Call `finish()` only at clean end of input. This consumes the parser. Success returns the original text of one JSON object. It still needs [`validateExplanation`](../apps/desktop/src/intelligence/explanation.ts) with the original target, source and first line. The provider response ID identifies the stream. The editor request ID, revision and offsets independently identify the selection. Recheck the current selection and consent before display.

The parser accepts a narrow subset of the [Responses events](https://developers.openai.com/api/reference/resources/responses/streaming-events). It requires `response.created`, optional `response.in_progress`, optional reasoning metadata, one assistant message with one output-text part, then `response.completed` with completed status. Sequence numbers must be consecutive. Response and item IDs must match across events and snapshots. Every final text copy must equal the accumulated deltas. A matching terminal snapshot alone cannot repair a missing event.

The [shared JSON check](../apps/desktop/src-tauri/src/providers/json.rs) requires each event and the assembled explanation to be a single nonempty JSON object. Within each object, keys must be unique after JSON escape decoding, even inside arrays and unrecognized event metadata. For example, `text` and `t\u0065xt` in one claim conflict. Separate claims may reuse field names. An ambiguous event permanently stops the stream with `InvalidEvent`. An ambiguous explanation returns `InvalidCandidate` at `finish()` without releasing text. This local restriction leaves the size limits and downstream evidence checks unchanged.

**Returned model.** Glimpse requires exactly one `response.model` string equal to `gpt-6.1-sol` in the created snapshot, every in-progress snapshot and the completed snapshot. The [snapshot check](../apps/desktop/src-tauri/src/providers/stream/events.rs) and request builder share the [same model constant](../apps/desktop/src-tauri/src/providers/chatgpt.rs). Missing, duplicate or different values discard the entire candidate. This conservative local rule may reject valid streams if the direct subscription route returns a versioned name or alias. Exact model echo on this route remains unverified.

[GPT-6.1 Sol](https://developers.openai.com/api/docs/models/gpt-6.1-sol) defaults to medium reasoning effort. OpenAI’s [reasoning guide](https://developers.openai.com/api/docs/guides/reasoning) shows that a reasoning item can precede the assistant message. Glimpse accepts up to eight sequential `reasoning` items before the message. Each needs a matching `response.output_item.added` and `response.output_item.done` pair with a unique ID and consecutive output index. The final snapshot must repeat those IDs in order, followed by the same message. After two reasoning items, for example, the message has output index 2 and its text still has content index 0.

The [item checks](../apps/desktop/src-tauri/src/providers/stream/output.rs) require an empty `summary` array and no nonempty reasoning content. Optional status must match the lifecycle stage. The parser discards opaque `encrypted_content`, which OpenAI says can change while an item streams. Only the IDs carry forward for matching. No reasoning text enters the candidate.

**Compatibility limits.** Eight items is a Glimpse limit. The request does not ask for reasoning summaries. Streams with summaries, reasoning text, interleaved items, unknown reasoning fields or more than eight reasoning items fail closed. Glimpse also rejects refusals, failed or incomplete responses, intermediate commentary, tools, annotations, extra messages, conflicting payloads and unknown events. A `[DONE]` marker cannot substitute for completion and is rejected even after completion.

The [SSE framing](../apps/desktop/src-tauri/src/providers/stream/framing.rs) follows the [HTML event stream rules](https://html.spec.whatwg.org/multipage/server-sent-events.html) for UTF-8, an initial BOM, comments, CR/LF/CRLF line breaks, joined data lines and blank-line dispatch. Optional event names must match the JSON type. Glimpse rejects invalid UTF-8, other fields and unfinished frames. Local limits are 2 MiB of raw input, 128 KiB per frame counting CRLF as one line break, 256 printable ASCII bytes per ID without spaces and 8,192 UTF-16 units of candidate text. Exceeding a limit discards the whole result.

## ChatGPT blockers for live use

The offline policy checks supplied facts. It cannot authenticate their origin, prove the catalog belongs to the selected account or verify that source still matches the reviewed revision. A trusted native adapter would need to bind fresh account evidence, selection, model, workspace consent and cancellation state together. The billing blocker above still applies.

OpenAI documents [strict JSON Schema via Responses `text.format`](https://developers.openai.com/api/docs/guides/structured-outputs). The direct subscription guide does not explicitly confirm this exact schema on that route. Treat compatibility as unverified. Any rejection must stop the operation without weakening the schema or changing the billing path. The offline parser cannot verify transport integrity or distinguish clean EOF from a caller reporting completion after an I/O error.

- **Sign-in and permission.** OpenAI’s [registration flow](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) binds a client to an account and workspace. Only the exact `chatgpt.tokens.use.direct` scope in the validated grant establishes plan permission. Identity alone cannot establish it. The [usage guidelines](https://developers.openai.com/siwc/ui-ux-guidelines) cover consent and visible limits.
- **Request constraints.** OpenAI’s [direct route](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) uses an account-available model and `POST https://api.openai.com/v1/responses` with `store: false`, `stream: true` and an input array. The [preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) exclude background mode and `max_output_tokens`.
- **Limits and disconnects.** OpenAI’s [recovery guidance](https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery) distinguishes an app limit from overall plan exhaustion. Confirmed revocation requires fresh authorization. OpenAI does not push disconnect notifications.

## Offline verification

From `apps/desktop/src-tauri`, run

```sh
cargo test --locked --offline --lib providers::tests
```

These synthetic library tests cover policy decisions, model selection, input bounds, JSON isolation, evidence schema shape and stream parsing. Use the filter `providers::tests::streaming` for byte splits, Unicode, limits, cancellation and rejected event sequences alone. These tests do not exercise the workspace command, desktop UI, provider admission or live billing.
