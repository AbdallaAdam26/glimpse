# OpenCode Go for selection explanations

> **Earlier design.** This describes plans or features from before the [simpler desktop app](../apps/desktop/README.md). It is kept for reference.

**Current direction.** [Decision 05a](../DECISIONS.md#05a--provider-managed-subscription-billing) supersedes the zero-overage prerequisite below. OpenCode manages subscription billing. Glimpse must disclose the provider’s settings, respect request consent and stop on quota errors. The [desktop connection](PROVIDERS.md#connect-opencode-go) implements this decision. The signed-in CLI returned a live explanation for a synthetic selection on macOS. The Console route has synthetic coverage. The notes below document the original investigation.

**Original decision · 2026-12-28** — Prioritize a direct Go adapter for Qwen3.8 Flash. Keep it offline and disabled until Glimpse can enforce subscription-only use. Glimpse has no in-app Go connection.

The coordinator used the official [OpenCode CLI](https://opencode.ai/docs/cli/commands/) with Go Qwen3.8 Flash on synthetic JavaScript and Python. Glimpse accepted the real answers through replay. This verifies those examples only. The CLI supports `opencode run`, explicit `--model opencode-go/qwen3.8-flash` and `--format json`. CLI output is a separate format. Glimpse should neither launch the agent nor inherit its sessions, tools or [permissions](https://opencode.ai/docs/permissions/).

## Original route and billing investigation

- **Direct API.** Use the [Go base URL](https://opencode.ai/docs/console/harnesses/) with the [model’s native Messages API](https://opencode.ai/docs/console/models/), `POST https://opencode.ai/inference/go/anthropic/v1/messages`, model `qwen3.8-flash`. Confirm availability against `GET /inference/go/v1/models`. Go expects coding-agent traffic, a distinct Glimpse user agent and a stable opaque `x-opencode-session` per conversation.
- **Permission.** [Console keys](https://opencode.ai/docs/console/api/) are workspace-scoped. Models → Request permits inference. The [Go usage endpoint](https://opencode.ai/docs/console/go/#usage) uses the same bearer key. Go and Go Plus cover the subscriber’s personal key or a service account key. Go Teams covers member keys and excludes service accounts. Key permission alone cannot establish coverage.
- **Usage.** `GET https://opencode.ai/inference/go/v1/usage` returns `usage.rolling` (five hours), `weekly` and `monthly`. Require fresh, complete meters with `status: ok`, integer `percent` from 0 through 99 and a future ISO 8601 `resetsAt`. Block on `rate-limited`, 401, 403, missing or uncertain data.
- **Former blocker.** [Use balance](https://opencode.ai/docs/console/go/#usage-beyond-limits) permits paid overflow and starts enabled on Go Teams. Require it off. The meters neither reserve allowance nor attest to this setting. No per-request prohibition was found. [Final usage](https://opencode.ai/docs/console/api/inference/) reports `usage.opencode.billing_source` and `usage.cost` too late to prevent spending.

## Can a read-only check prove zero overage?

**Original policy.** An existing zero cap can protect Go usage once enforced. The public API can show the saved rule, but it cannot establish that the inference service will enforce it for the next request. Keep balance fallback unverified on this evidence alone.

[Console budgets](https://opencode.ai/docs/console/budgets/) exclude included Go usage and count extra Go usage billed to credits. Every applicable cap must allow the request, so one enforced all-spend zero cap suffices for covered charges. A positive cap with no apparent headroom is unsafe because spend resets and concurrent requests can overlap. A budget also says nothing about subscription eligibility, privacy, consent or the [Use balance setting](https://opencode.ai/docs/console/go/#usage-beyond-limits).

### Read-only evidence route

1. The [Budget policies API](https://opencode.ai/docs/console/api/budget-policies/) lists saved rules via `GET https://opencode.ai/console/api/v2/budget-policies`. It requires `budgets:read` in the **same Console workspace** as inference. The local folder grant cannot establish that binding. Eligible readers are service accounts or owners/admins using a personal key or Console session. Models-only keys and ordinary member keys cannot list policies. Never request write access, change rules or probe with inference.
2. For a conservative check, require a successful, unambiguous list containing an `audience.mode` of `workspace` with at least one rule matching **all** of the following fields together. This deliberately avoids relying on membership or model matching. In particular, `everyone` excludes service accounts.
   - `kind: "budget"`, numeric `limitDollars: 0`, `scope: "combined"`, `period: "day"` or `"month"`, and `per` omitted or `"set"`.
   - An unrestricted selector containing only the required boolean `includeUnknownPrice`. That flag affects price thresholds only. Reject vendor, price and model filters.
   - No `endsAt`. Expired rules remain visible. Treat missing, malformed, inaccessible or uncertain evidence as unknown.
3. Allow for the [documented propagation delay](https://opencode.ai/docs/console/api/budget-policies/#limits) of up to one minute. For diagnostics, compare the same policy and rule IDs, contents and timestamps across fresh reads more than a minute apart. Discard observations on authorization or workspace changes. Even stable observations only establish a configured cap. Neither `createdAt` nor `updatedAt` acknowledges enforcement.

### Remaining race

The list exposes no effective-status acknowledgment or revision that inference can require. Policy writes are unversioned. An administrator could raise or delete the cap between the final read and admission. [Enforcement happens at request start](https://opencode.ai/docs/console/budgets/#when-a-budget-is-reached), and tightening a rule leaves admitted requests running. A budget denial (HTTP 429) cannot identify the rule, and checking the final bill cannot prevent a charge.

The missing guarantee is a provider-enforced subscription-only request option or an atomic admission check pinned to an effective zero cap that rejects paid fallback. The reviewed public docs describe neither. This is a documentation review only. No account inspection, policy writes or live requests are required.

## Next offline contract

Use synthetic fixtures only. Require workspace consent and one explicitly reviewed, bounded selection. [Go lists zero-day retention for Qwen3.8 Flash](https://opencode.ai/docs/console/go/#privacy). Check workspace region and training policy separately. Exclude paths, surrounding files, secrets, account details and raw logs.

Accept one complete final text answer. Offer no tools. Reject tool calls, refusals, partial output, cancellation and stale targets. Apply the [explanation validator](../apps/desktop/src/intelligence/explanation.ts), then require every claim’s absolute UTF-16 span to cite relevant code in the selected revision. Reject braces, punctuation or whitespace alone. The current validator rejects delimiter-only spans but cannot determine semantic relevance. Test both JS and Python with valid evidence and deliberately unrelated spans. Never retry through another model, provider, free tier or paid balance.
