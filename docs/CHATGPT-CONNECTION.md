# Codex as a ChatGPT connection

> **Earlier design.** This describes plans or features from before the [simpler desktop app](../apps/desktop/README.md). It is kept for reference.

**Decision · 2026-12-29. Keep dispatch disabled.** Codex can own sign-in and report limits. The reviewed interfaces cannot guarantee both included-only billing and tool-free processing of just the reviewed selection. Keep the [existing eligibility checks](PROVIDERS.md) for every route.

## What the client can verify

The [local app-server](https://developers.openai.com/codex/app-server/) is the best fit for a future native client. Use JSON-RPC over stdio with Codex-managed `chatgpt` authentication only. Codex handles [token storage and refresh](https://developers.openai.com/codex/auth/). Glimpse must never read the credential store, supply tokens or accept API-key fallback. Check `account/read` and invalidate pending work on `account/updated`. Discard identifying fields.

`account/rateLimits/read` and `account/rateLimits/updated` expose usage windows and optional credit information. These snapshots cannot reserve allowance or prohibit credit use. Another client can consume headroom before admission. [OpenAI’s rate card](https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business) says Codex can automatically draw existing Plus or Pro credits after a limit. Business can draw workspace credits, and some seats use credits immediately. Disabling purchases or auto-reload leaves existing credits spendable.

## Input and output boundaries

- App-server accepts text in `turn/start` with a per-turn `outputSchema`. The [Python SDK](https://developers.openai.com/codex/sdk/) wraps app-server and adds no documented billing guarantee.
- [CLI automation](https://developers.openai.com/codex/noninteractive/) supports `codex exec -` for stdin and `--output-schema` for the final answer. An empty working directory outside the project with [`--skip-git-repo-check`, `--ignore-user-config` and `--ephemeral`](https://developers.openai.com/codex/cli/reference/) reduces ambient context and avoids session rollout files. Authentication still uses Codex’s own state.
- A read-only sandbox permits reads. [Disabling shell and web search](https://developers.openai.com/codex/config-reference/) addresses individual tools. No reviewed contract guarantees that every tool, instruction source and project read is excluded. Schema validation alone cannot establish what the agent read.

Reconsider when the provider enforces a request-level refusal of any extra usage and the client can verify selection-only isolation before sending. Retain consent, cancellation, stale-selection checks and independent evidence validation.
