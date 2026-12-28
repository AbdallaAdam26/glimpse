# OpenCode Go for selection explanations

**Decision · 2026-12-28** — Prioritize a direct Go adapter for Qwen3.8 Flash. Keep it offline and disabled until Glimpse can enforce subscription-only use. Glimpse has no in-app Go connection.

The coordinator used the official [OpenCode CLI](https://opencode.ai/docs/cli/commands/) with Go Qwen3.8 Flash on synthetic JavaScript and Python. Glimpse accepted the real answers through replay. This verifies those examples only. The CLI supports `opencode run`, explicit `--model opencode-go/qwen3.8-flash` and `--format json`. CLI output is a separate format. Glimpse should neither launch the agent nor inherit its sessions, tools or [permissions](https://opencode.ai/docs/permissions/).

## Supported route and billing boundary

- **Direct API.** Use the [Go base URL](https://opencode.ai/docs/console/harnesses/) with the [model’s native Messages API](https://opencode.ai/docs/console/models/), `POST https://opencode.ai/inference/go/anthropic/v1/messages`, model `qwen3.8-flash`. Confirm availability against `GET /inference/go/v1/models`. Go expects coding-agent traffic, a distinct Glimpse user agent and a stable opaque `x-opencode-session` per conversation.
- **Permission.** [Console keys](https://opencode.ai/docs/console/api/) are workspace-scoped. Models → Request permits inference. The [Go usage endpoint](https://opencode.ai/docs/console/go/#usage) uses the same bearer key. Go and Go Plus cover the subscriber’s personal key or a service account key. Go Teams covers member keys and excludes service accounts. Key permission alone cannot establish coverage.
- **Usage.** `GET https://opencode.ai/inference/go/v1/usage` returns `usage.rolling` (five hours), `weekly` and `monthly`. Require fresh, complete meters with `status: ok`, integer `percent` from 0 through 99 and a future ISO 8601 `resetsAt`. Block on `rate-limited`, 401, 403, missing or uncertain data.
- **Hard blocker.** [Use balance](https://opencode.ai/docs/console/go/#usage-beyond-limits) permits paid overflow and starts enabled on Go Teams. Require it off. The meters neither reserve allowance nor attest to this setting. No per-request prohibition was found. [Final usage](https://opencode.ai/docs/console/api/inference/) reports `usage.opencode.billing_source` and `usage.cost` too late to prevent spending.

## Next offline contract

Use synthetic fixtures only. Require workspace consent and one explicitly reviewed, bounded selection. [Go lists zero-day retention for Qwen3.8 Flash](https://opencode.ai/docs/console/go/#privacy). Check workspace region and training policy separately. Exclude paths, surrounding files, secrets, account details and raw logs.

Accept one complete final text answer. Offer no tools. Reject tool calls, refusals, partial output, cancellation and stale targets. Apply the [explanation validator](../apps/desktop/src/intelligence/explanation.ts), then require every claim’s absolute UTF-16 span to cite relevant code in the selected revision. Reject braces, punctuation or whitespace alone. The current validator rejects delimiter-only spans but cannot determine semantic relevance. Test both JS and Python with valid evidence and deliberately unrelated spans. Never retry through another model, provider, free tier or paid balance.
