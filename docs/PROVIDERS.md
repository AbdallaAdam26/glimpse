# Review AI access

**Local only.** Open **Review AI access** for a supported block in a workspace file to see its line range, UTF-8 size with LF line endings and the direct subscription options in this build. Opening the review grants no permissions, connects no accounts and sends no source to a provider.

- **ChatGPT and OpenCode Go · Disabled** — Glimpse keeps subscription use off by default. This status says nothing about your account or remaining allowance.
- **Claude and OpenCode ACP · Unsupported** — Glimpse has no direct subscription route through these options.
- **Unable to verify AI access** — The local check failed or returned an unexpected result. Access stays blocked.

## How the local review works

The [desktop review](../apps/desktop/src/intelligence/AccessReview.tsx) computes the range and size in the editor. It passes only the workspace grant ID, file path and workspace-relative path to the [`explanation_preflight` workspace command](../apps/desktop/src-tauri/src/workspace/commands/active.rs). The [native check](../apps/desktop/src-tauri/src/workspace/preflight.rs) verifies the opening grant, active file identity, paths and exclusions. A successful reply contains only provider IDs and statuses.

The [desktop library](../apps/desktop/src-tauri/src/lib.rs) exposes [`glimpse::providers`](../apps/desktop/src-tauri/src/providers/mod.rs). The workspace check uses the default policy and empty access evidence. It never reads credentials, tests a connection or runs inference.

## Local safeguard before request preparation

After the existing selection and size checks, both offline request builders run a [local source check](../apps/desktop/src-tauri/src/providers/source_guard.rs) before serializing JSON. It blocks embedded private-key headers and quoted literals assigned to `password`, `apiKey`, `accessToken`, `refreshToken` and `clientSecret`. Names are case insensitive and compound names can use underscores or hyphens. A match blocks the entire selection. The check neither logs nor redacts the source.

The same assignment rules cover `Authorization`, `Proxy-Authorization` and `X-API-Key` in any letter case. These header names require the exact hyphens shown. A quoted `Bearer` or `Basic` prefix makes the value a literal even when the rest is a variable reference. A standalone reference remains exempt.

After the final `:` or `=`, the guard skips only spaces, tabs and line breaks before the opening quote. It can cross blank lines but stops at comments or code. The guard recognizes LF, CRLF and lone CR. Both request builders still require LF-normalized selections.

As in the [editor warnings](../apps/desktop/src/editor/sourceWarnings.ts), single quotes, double quotes and backticks must close on the opening line. An unfinished edit or a backtick template that continues onto another line blocks preparation, even if the value so far looks empty or indirect. Only closed values qualify for the empty, whitespace-only or simple reference exemptions.

Core needs no additional call. For a flagged selection, `ResponsesRequirements::prepare` returns `Err(PreparationError::InvalidSelection)` after model validation. `go::prepare_body` returns `None`, which `go_gate::prepare` maps to `Error::InvalidSelection` after eligibility checks. These errors contain no source or matched value.

After trimming whitespace, the check allows a single braced reference such as `${name}` or `${settings.token}`. Each dot-separated segment must start with an ASCII letter or underscore and continue with ASCII letters, digits or underscores. Unbraced references such as `$NAME` and `$settings.token` remain allowed. Mixed values such as `fixture-${suffix}`, adjacent placeholders, malformed paths and expressions inside braces block preparation.

Review the selection before sharing it. Examples in comments and legitimate template expressions can trigger this check. A comment between the assignment operator and the quote can prevent detection. Generic `token` and `secret` fields, other unrecognized names and indirect assignments can also pass. Accepted source stays unchanged.

## Visible evidence for both providers

The [shared prompt](../apps/desktop/src-tauri/src/providers/schema.rs) requires visible claim prose and a span of code that directly supports each claim. Anchor the citation on the first line within the span that contains meaningful code. A closing brace padded with zero-width spaces cannot anchor a claim. Any combination of whitespace, structural delimiters, control characters and Unicode default ignorable characters alone is insufficient.

Each behavior, strength and tradeoff must include at least one Unicode letter or number outside `Default_Ignorable_Code_Point`. Punctuation, symbols, operators, emoji and invisible filler alone cannot satisfy this prose check. A single qualifying character passes this minimum, so the check cannot guarantee a useful explanation.

Cited code has a separate visibility rule. Multilingual identifiers, operators and emoji sequences can provide visible evidence even without letters or numbers. Count all original UTF-16 code units when measuring offsets, including invisible characters and line breaks. Neither builder strips characters from the reviewed source.

The Rust envelope parsers return original candidate text. After matching the request ID, revision and selection bounds, [ReviewedSelection](../apps/desktop/src-tauri/src/reviewed_selection.rs) must call [`providers::valid_evidence(candidate, source, from)`](../apps/desktop/src-tauri/src/providers/evidence.rs) with the reviewed source and its absolute start. A failed evidence check maps to `WrongCandidate`. The helper returns only a boolean and never rewrites the answer.

The native check requires exactly the target fields, one behavior claim and arrays of up to three strengths and three tradeoffs each. Each claim has only `text`, `from` and `to`. It rejects duplicate JSON keys, invisible prose, control and bidirectional formatting characters in prose, and repeated claims after normalizing whitespace and a final period. Limits are 8,192 UTF-16 units per candidate and 240 per claim text. Every half-open span must lie within the selection, preserve surrogate pairs and contain meaningful characters.

The [frontend validator](../apps/desktop/src/intelligence/explanation.ts) remains authoritative for display and computes the first meaningful citation offset and line. Neither check can establish semantic relevance, detect every paraphrase or guarantee the narrowest supporting span. Native offsets require unsigned integer JSON tokens, so decimal or exponent notation can fail even when JavaScript reads an integer.

Run `cargo test --locked --offline --lib providers::tests::evidence` from `apps/desktop/src-tauri` for the synthetic fixture and boundary cases.

## Supported paths reviewed 2026-12-28

| Provider | First-party support | Glimpse decision |
| --- | --- | --- |
| ChatGPT | OpenAI documents [optional plan permission for open-source and locally hosted apps](https://developers.openai.com/siwc/token-sharing-open-source). Paid or remotely hosted distribution requires separate review. [Account and workspace rules](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites) distinguish supported open-source tools, available across ChatGPT plans, from commercial integrations. | Direct HTTP Responses is a candidate for the local MIT desktop app. Never infer eligibility from plan name, installation or identity. The grant gives no access to chat history. |
| Claude | [Anthropic’s terms and credential rules](https://code.claude.com/docs/en/legal-and-compliance) direct app developers to a user API key or supported cloud provider such as Bedrock or Foundry. End users can separately sign in to unmodified Claude Code under Anthropic’s conditions, including retaining its authentication options. | No embedded Claude.ai login, forwarding subscription credentials or running Claude Code. API and cloud usage would need separate spending controls. |
| OpenCode ACP | [ACP](https://opencode.ai/docs/acp/) runs `opencode acp` as a local child over JSON-RPC on stdin/stdout and loads directory configuration. [Provider setup](https://opencode.ai/docs/providers/) includes ChatGPT sign-in and API keys. | ACP identifies a transport. A successful login cannot guarantee the upstream destination or included billing. Glimpse does not start OpenCode or use its configuration. |
| OpenCode Go | [Go](https://opencode.ai/docs/console/go/) supports a direct subscription route with shared usage limits and optional paid overflow. | [Go route decision](OPENCODE-GO.md). Gated Messages transport is implemented. The desktop has no live account or dispatch wiring. |

**ChatGPT billing controls reviewed 2026-12-29.** [OpenAI’s usage settings](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites) document a weekly app limit below 100% that prevents personal Go, Plus and Pro app credit use. At 100%, personal credit use still requires a separate opt-in. Business Standard and Premium depend on workspace limits and permissions. Usage-based Business members use credits only. The [direct preview](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) documents no per-request included-only switch. Glimpse has no verified read of the effective controls on this route. Keep dispatch disabled and billing unknown until it can establish that credit use is prevented.

## OpenCode Go offline eligibility

`Provider::OpenCodeGo` maps to `Capability::GoPlanPreview`. The [Go policy](../apps/desktop/src-tauri/src/providers/go/mod.rs) defaults to disabled. Only its `SelectionOnly` mode checks Go eligibility. ChatGPT’s `ChatGptSelectionOnly` rejects Go even with a fully eligible ChatGPT grant.

1. [`go::Usage::parse`](../apps/desktop/src-tauri/src/providers/go/usage.rs) takes an HTTP status, response bytes and the original observation time in Unix milliseconds. It makes no request. The [Go usage contract](https://opencode.ai/docs/console/go/#usage) supplies `usage.rolling`, `weekly` and `monthly`. Glimpse requires HTTP 200, all three meters, `status: "ok"`, integer `percent` from 0 through 99 and future `resetsAt` values. Failed refreshes must discard any previous snapshot.
2. `go::Policy::check_selection` takes the provider, independently supplied access facts, optional parsed usage and current Unix milliseconds. It rejects missing workspace consent, missing [Models → Request permission](https://opencode.ai/docs/console/api/), unconfirmed subscription coverage, unapproved [privacy settings](https://opencode.ai/docs/console/go/#privacy) and any uncertainty about balance fallback. This lower-level check alone cannot detect evidence from another account.

Glimpse limits the body to 4 KiB, rejects unexpected fields and accepts UTC timestamps ending in `Z` with whole seconds or three fractional digits. A snapshot expires at the earliest meter reset or 60 seconds after observation, whichever comes first. A clock reading before observation also blocks the check. These are local safeguards.

**Go billing controls reviewed 2026-12-29.** [Use balance](https://opencode.ai/docs/console/go/#usage-beyond-limits) permits paid overflow on individual Go and Go Plus and starts enabled on Go Teams. Require it off. [Console budgets](https://opencode.ai/docs/console/budgets/) also document a server-side zero-dollar cap. Included Go usage is exempt and paid Go overage counts. An enforced zero cap covering the requesting principal and model therefore blocks that spending. For individual Go and Go Plus, [usage](https://opencode.ai/docs/console/go/#usage) covers the subscriber’s personal key or a service account key. Teams covers members’ personal keys.

The [budget policies API](https://opencode.ai/docs/console/api/budget-policies/) describes a conservative sufficient scope for a zero cap. Look for a workspace audience, combined scope, budget rule with `limitDollars: 0`, all-spend selector `{}` and no expiry. Listing needs `budgets:read` on an authorized service account or owner/admin key. A regular member cannot list policies. Changes can take up to a minute to reach enforcement. Checks occur at request start. A saved rule, usage snapshot or post-request cost alone cannot establish current enforcement. Glimpse has no live control verification. Keep `BalanceFallback` unknown unless paid overflow is demonstrably prevented.

### Go model availability

OpenCode documents [inference model lists](https://opencode.ai/docs/console/api/models/#inference-model-lists) for `GET /inference/go/v1/models`. The public list and workspace-filtered list share the same shape. The [offline parser](../apps/desktop/src-tauri/src/providers/go/catalog.rs) can confirm catalog membership only. A future caller must establish that the response came from the Go route under the same authorization as the usage evidence. A public listing cannot establish workspace availability. Models → Read and Models → Request are separate permissions.

Glimpse requires HTTP 200, a JSON list envelope with unique keys, at most 256 KiB and at most 128 entries. Exactly one entry must match [Qwen3.8 Flash](https://opencode.ai/docs/console/models/) by name and exact ID `qwen3.8-flash`, with chat type, zero retention and the [Go Messages route](https://opencode.ai/docs/console/harnesses/) and SDK. Duplicate IDs, conflicting target names and missing routing metadata block the check.

These are conservative local acceptance rules. OpenCode shows a trimmed example, not a complete Go Qwen entry. Glimpse requires the example owner `opencode`, boolean Go flags and a non-null `monthly_usage` field. It does not interpret that field or validate unrelated metadata. A reduced catalog during a metadata outage or a different field representation can fail validation. Listing a model proves neither plan coverage nor privacy approval nor protection against paid overflow.

The [offline Go gate](../apps/desktop/src-tauri/src/go_gate.rs) checks `Current.catalog` through `Session::catalog_current` in both `go_gate::prepare` and `Pending::accept`. After the policy checks pass, missing, foreign, future-dated or expired evidence returns `Error::CatalogUnavailable`. A refresh can replace the catalog within the original active authorization generation. The catalog expires independently of usage at 60 seconds.

Capture the session handle before collecting the catalog. Call `SessionId::parse_catalog(&self, http_status: u16, body: &[u8], observed_at_ms: u64) -> Option<BoundCatalog>` with the original observation time in Unix milliseconds. Clear previous evidence on failure. The parser cannot invalidate a copy the caller retains.

**Local privacy and region restrictions.** On every parse, including a refresh in the same session, Glimpse requires the exact `qwen3.8-flash` entry to declare `training: false`, `limited_regions: false` and `zdr: true` under `go`. A missing, nonboolean or opposite value rejects the catalog. Other models may have different boolean values. This conservative subset excludes region-limited models even where access might be allowed. The [Go privacy information](https://opencode.ai/docs/console/go/#privacy) and these flags alone cannot establish workspace privacy approval or regional eligibility.

Run `cargo test --locked --offline --lib providers::tests::go::catalog` from `apps/desktop/src-tauri` for synthetic coverage.

### Account and authorization binding

[Console keys](https://opencode.ai/docs/console/api/) act for a member or service account in one workspace. The [Go usage endpoint](https://opencode.ai/docs/console/go/#usage) uses the same key as inference. Its documented meters contain no account or authorization generation. Identical meter values cannot establish a common origin.

The [Core Go gate](../apps/desktop/src-tauri/src/go_gate.rs) uses [`Policy::check_bound_selection`](../apps/desktop/src-tauri/src/providers/go/session.rs) both before building a request and before releasing a candidate. `go_gate::prepare` retains the original `SessionId`, workspace consent lease and reviewed selection in `Pending`. `Pending::accept` rechecks the original lease against the current workspace, Go capability and Messages destination. It checks current access and usage against the original session generation, then verifies the selection and candidate target.

A new consent grant cannot revive a revoked lease. After session rotation, even matching new access and fresh usage cannot authorize an older request. A meter refresh within the original active generation is allowed if all checks still pass. The session handle stays in memory and contains no account data or credential.

**Live use remains blocked.** There is no live Go account integration or desktop dispatch path. The gate cannot authenticate evidence or detect an unreported account switch. A future caller must meet these prerequisites.

1. Verify the account and provider workspace, model permission, plan coverage, privacy approval and prevention of paid fallback. Obtain explicit workspace consent and review the exact selection.
2. Call `session.begin()` for each authorization, including account or provider workspace changes and same-account reauthorization. Cancel pending work and invalidate prior consent on changes. Call `session.revoke()` on disconnect or invalidation.
3. Capture the session handle before collecting evidence. Use `id.bind_access(access)` and `id.parse_usage(status, body, observed_at_ms)` for that authorization only. Discard late results and clear cached usage on refresh failure. Never relabel old evidence with a new handle.
4. Use the gate with current state at both boundaries and validate the candidate’s evidence against the reviewed source before display.

Run `cargo test --locked --offline --lib go_gate::tests` and `cargo test --locked --offline --lib providers::tests::go::session` from `apps/desktop/src-tauri` for the synthetic regressions.

## Go Messages transport

The [blocking adapter](../apps/desktop/src-tauri/src/providers/go/transport.rs) can send a real HTTPS request. Desktop activation remains disabled. Confirm Glimpse qualifies for [Go coding-agent use](https://opencode.ai/docs/console/go/). Verify current [retention](https://opencode.ai/docs/console/go/#privacy), [catalog privacy flags](https://opencode.ai/docs/console/api/models/#inference-model-lists) and workspace policy independently. Qwen3.8 Flash lists zero days of retention. That alone cannot establish training or regional eligibility.

1. Keep `go::message_sender(&expected, key, conversation)` private to the library behind the [Go gate](../apps/desktop/src-tauri/src/go_gate.rs). Its one-shot callback accepts `(&go::SessionId, &str, &AtomicBool)` and returns `Result<(u16, Vec<u8>), go::TransportError>`. [Core’s blocking worker](../apps/desktop/src-tauri/src/go_request.rs) lives in the separate desktop binary and needs a gated library entry point to use this adapter. Reuse the original pending request and its prepared body. The caller must bind the key to the same authorization as the catalog and usage evidence. Supply a stable opaque conversation ID of 1–128 ASCII letters, digits, underscores or hyphens. Keep account identifiers and file paths out of it.
2. The sender accepts only a byte-for-byte match to the [Go request builder](../apps/desktop/src-tauri/src/providers/go/request.rs) within a 1 MiB serialized limit. This checks the wire format and selection content. Only Core can verify the reviewed file, workspace permission and billing evidence. Never expose the sender as a standalone desktop command.
3. The [HTTP adapter](../apps/desktop/src-tauri/src/providers/go/transport/http.rs) uses blocking reqwest with native TLS and only posts to `https://opencode.ai/inference/go/anthropic/v1/messages`. It sets the [bearer header](https://opencode.ai/docs/console/api/inference/), a versioned Glimpse user agent and `x-opencode-session`. The client disables proxies, redirects, retries and automatic decompression. Connection and total timeouts are 10 and 60 seconds. Errors contain local categories or status codes. Never log the request or response.
4. The sender checks session identity and cancellation before sending, between reads and before returning. Cancellation cannot interrupt a blocked socket immediately or recall a sent request. Only HTTP 200 with a nonempty body of at most 64 KiB passes transport checks. Treat these bytes as untrusted. Core must recheck workspace, consent, policy, selection and freshness and call `Pending::accept` for envelope, billing, target and evidence checks. Never retry an ambiguous transfer or assume it consumed no allowance.

Run `cargo test --locked --offline --lib providers::go::transport` from `apps/desktop/src-tauri`. Tests construct requests and inject synthetic responses. They do not perform network I/O, verify provider admission or exercise billing.

## OpenCode Go offline request body

[`providers::go::prepare_body(&Selection) -> Option<String>`](../apps/desktop/src-tauri/src/providers/go/request.rs) returns `None` when [selection validation](../apps/desktop/src-tauri/src/providers/selection.rs) fails. Otherwise it produces private JSON in memory. Use `go_gate::prepare` to enforce the policy and retain the reviewed selection. The helper creates no client or headers and sends nothing.

OpenCode lists [`qwen3.8-flash`](https://opencode.ai/docs/console/models/) on the [Messages route](https://opencode.ai/docs/console/harnesses/) and [requires `max_tokens`](https://opencode.ai/docs/console/api/inference/). Glimpse sets a local output ceiling of 2,048 tokens and `stream: false`. The [native Messages format](https://platform.claude.com/docs/en/api/messages/create) puts instructions in top-level `system`. The only user message contains the exact selection, without wrappers, file paths added by Glimpse or neighboring context.

The system prompt treats source as untrusted, pins `requestId`, `revision`, `from` and `to`, and includes the [explanation schema and evidence rules](../apps/desktop/src-tauri/src/providers/schema.rs). No tools or provider-specific schema extensions are requested. Instructions alone cannot guarantee compliance. Reject truncated answers and validate the returned target and absolute UTF-16 evidence spans before display. The focused synthetic test filter is `providers::tests::go::request`.

## OpenCode Go offline response parsing

[`go::parse_message(http_status, body)`](../apps/desktop/src-tauri/src/providers/go/message.rs) accepts a complete nonstreaming response in memory. OpenCode lists [Qwen3.8 Flash](https://opencode.ai/docs/console/models/) under [Anthropic Messages](https://opencode.ai/docs/console/api/inference/). Glimpse accepts a narrow subset of the [native message envelope](https://platform.claude.com/docs/en/api/messages/create).

- Require HTTP 200, a message ID, `type: "message"`, assistant role, exact model `qwen3.8-flash`, [`stop_reason: "end_turn"`](https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons), null `stop_sequence` and exactly one text block. Reject refusals, tools including reported server tool use, thinking blocks, extra blocks, unknown envelope fields and partial or streamed data.
- The [billing check](../apps/desktop/src-tauri/src/providers/go/billing.rs) requires positive input and output counts, `usage.opencode.billing_source` of `go` or `go-plus`, an exact numeric zero in `usage.cost` and positive finite `usage.opencode.allowance`. Estimates fail. [OpenCode’s cost reference](https://opencode.ai/docs/console/api/inference/#cost) also lists free, balance and own-key sources. Zero alone cannot identify a subscription. This checks a report supplied after completion. It cannot authenticate the report, prove fallback was disabled or grant permission for another request.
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

## Hard blockers for live use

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
