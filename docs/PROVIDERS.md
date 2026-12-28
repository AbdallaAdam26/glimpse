# Review AI access

**Local only.** Open **Review AI access** for a supported block in a workspace file to see its line range, UTF-8 size with LF line endings and the direct subscription options in this build. Opening the review grants no permissions, connects no accounts and sends no source to a provider.

- **ChatGPT · Disabled** — Glimpse keeps subscription use off by default. This status says nothing about your account or remaining allowance.
- **Claude and OpenCode · Unsupported** — Glimpse has no direct subscription route for these providers.
- **Unable to verify AI access** — The local check failed or returned an unexpected result. Access stays blocked.

## How the local review works

The [desktop review](../apps/desktop/src/intelligence/AccessReview.tsx) computes the range and size in the editor. It passes only the workspace grant ID, file path and workspace-relative path to the [`explanation_preflight` workspace command](../apps/desktop/src-tauri/src/workspace/commands/active.rs). The [native check](../apps/desktop/src-tauri/src/workspace/preflight.rs) verifies the opening grant, active file identity, paths and exclusions. A successful reply contains only provider IDs and statuses.

The [desktop library](../apps/desktop/src-tauri/src/lib.rs) exposes [`glimpse::providers`](../apps/desktop/src-tauri/src/providers/mod.rs). The workspace check uses the default policy and empty access evidence. It never reads credentials, tests a connection or runs inference.

## Supported paths reviewed 2026-12-28

| Provider | First-party support | Glimpse decision |
| --- | --- | --- |
| ChatGPT | OpenAI documents [optional plan permission for open-source and locally hosted apps](https://developers.openai.com/siwc/token-sharing-open-source). Paid or remotely hosted distribution requires separate review. [Account and workspace rules](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites) distinguish supported open-source tools, available across ChatGPT plans, from commercial integrations. | Direct HTTP Responses is a candidate for the local MIT desktop app. Never infer eligibility from plan name, installation or identity. The grant gives no access to chat history. |
| Claude | [Anthropic’s terms and credential rules](https://code.claude.com/docs/en/legal-and-compliance) direct app developers to a user API key or supported cloud provider such as Bedrock or Foundry. End users can separately sign in to unmodified Claude Code under Anthropic’s conditions, including retaining its authentication options. | No embedded Claude.ai login, forwarding subscription credentials or running Claude Code. API and cloud usage would need separate spending controls. |
| OpenCode | [ACP](https://opencode.ai/docs/acp/) runs `opencode acp` as a local child over JSON-RPC on stdin/stdout and loads directory configuration. [Provider setup](https://opencode.ai/docs/providers/) includes ChatGPT sign-in and API keys. [Go](https://opencode.ai/docs/go/) can draw on a workspace balance beyond allowance when enabled. | ACP identifies a transport. A successful login cannot guarantee the upstream destination or included billing. Glimpse does not start OpenCode or use its configuration. |

**Billing blocker.** OpenAI allows eligible requests to consume personal or workspace credits under account controls. The reviewed [preview contract](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) provides no documented per-request switch guaranteeing included allowance only. Leave billing unknown or mark credits possible until an enforceable guarantee exists. A usage estimate, remaining quota, app cap or user assertion cannot establish that guarantee. No live dispatch is authorized.

## What a future explanation would require

The [selection policy](../apps/desktop/src-tauri/src/providers/policy.rs) requires explicit opt-in, [workspace consent](INTELLIGENCE.md#access-and-spending), a verified identity, separate plan permission, current eligibility and guaranteed included billing. A successful policy check returns request requirements only. Unknown, revoked, ineligible or exhausted access blocks the request. There is no fallback to API keys, credits, another model or another provider.

- **Sign-in and permission.** OpenAI’s [registration flow](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) binds a client to an account and workspace. Only the exact `chatgpt.tokens.use.direct` scope in the validated grant establishes plan permission. Identity alone cannot establish it. The [usage guidelines](https://developers.openai.com/siwc/ui-ux-guidelines) cover consent and visible limits.
- **Request constraints.** OpenAI’s [direct route](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference) uses an account-available model and `POST https://api.openai.com/v1/responses` with `store: false`, `stream: true` and an input array. The [preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) exclude background mode and `max_output_tokens`.
- **Limits and disconnects.** OpenAI’s [recovery guidance](https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery) distinguishes an app limit from overall plan exhaustion. Confirmed revocation requires fresh authorization. OpenAI does not push disconnect notifications.

## Offline verification

From `apps/desktop/src-tauri`, run

```sh
cargo test --locked --offline --lib providers::tests
```

These library tests cover local policy decisions and request requirements. They do not exercise the workspace command, desktop UI, account eligibility or live billing.
