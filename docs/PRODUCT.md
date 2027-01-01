# Glimpse · Product specification

> **Earlier design.** This describes plans or features from before the [simpler desktop app](../apps/desktop/README.md). It is kept for reference.

**Discovery baseline · Interviews 01–10**
Free, open-source desktop and terminal development environment. The [feature tracker](../FEATURES.md) records implementation separately. [Prototype 01](../index.html) is a historical sample with simulated analysis. Its visible chrome and eye logo are retired directions.

## The experience we are building

Open a repository, skim a file in a few passes, and tell someone what a function does, where its data comes from and what could break if it changes. Do this without composing a prompt. Stay in the same place to edit the function or delegate the work. Review exactly what changed before committing or sharing it.

Glimpse serves developers learning an unfamiliar system, maintaining their own code and supervising AI-generated changes. Reading is the entry point. A complete development environment is the long-term scope. Git stays inside Glimpse. No Glimpse account is required. External services can charge their own users.

## Specification map

| Area | Ownership |
| --- | --- |
| [Reading and interaction](DESIGN.md) | Opening, compression, controls, focus, stable navigation |
| [Editing](EDITOR.md) | Buffers, folds, language tools, save and recovery |
| [Intelligence](INTELLIGENCE.md) | Context, explanations, rich output, providers and budgets |
| [Agent supervision](AGENT-SUPERVISION.md) | Sessions, permissions, orchestration, review |
| [Git and GitHub](GIT.md) | Local changes, history, collaboration and recovery |
| [Personalization](CUSTOMIZATION.md) | Theme studio, settings, portability and access |
| [Identity](BRAND.md) | Symbol, type, icon, colors, voice and evaluation |
| [Technical boundaries](ARCHITECTURE.md) | Shared behavior, candidate stack and decision tests |
| [Delivery and verification](ROADMAP.md) | Ordered increments and exit conditions |

Approved behavior is described in present tense. Values labeled **trial** or **proposal** are reversible assumptions to evaluate in prototypes. [Silver Folio](../brand/silver-folio.svg) is the chosen symbol. The desktop uses Tauri 2 and [CodeMirror 6](../prototypes/editor/index.html). The remaining stack and release plan are proposals.

## First journey for design validation

Use the same five-file authentication example as prototype 01. Use fixtures on both clients before connecting a live provider.

1. Open atlas-api. Show a short description, entry points, recent local changes when available and one suggested reading path. Direct file opens bypass this overview. Never fabricate history for a folder without Git.
2. Choose middleware.ts. In the default preview follow requireAuth to validateSession. The incoming cookie and the cache dependency remain discoverable without a permanent side panel.
3. Skim the one-line explanation. Expand the missing-session guard, then inspect the expiration check and the final return. Explain the difference between a missing record and a failed read. Show evidence for each observation.
4. Peek at readCache, inspect its JSON parse failure and return. Switch density twice. The same logical block stays selected. A slow response for readCache must never replace the current explanation.
5. Edit an expiration boundary across a fold. Reveal affected lines, display stale analysis as stale, undo and restore the original contents.
6. In a later increment, ask an agent to add a boundary test. Review its test separately from existing edits. Stage that test, inspect its diff and stop before any remote action.

## Success criteria

- A first-time reader can identify the session source, a meaningful trade-off and a caller without asking the assistant or opening settings.
- A keyboard-only user can complete the same journey and recover from an incorrect jump. A screen reader can distinguish collapsed content, inferred claims and proposed edits.
- On a cold, offline launch, file navigation, syntax, structural folds, editing, local notes and local Git remain useful. No sign-in prompt blocks the reader.
- A user can say which lines a model saw, which edits an agent made, what is staged and which destination would receive a push.
- Disabling all intelligence leaves a coherent editor. Enabling it adds no permanent second focal point.

## Product boundaries

No silent source upload, automatic paid fallback, mandatory sync, separate Git application or bundled inference runtime in the initial scope. Agent execution, external tools, hosted operations and settings sync have separate permissions. Reading a repository alone never opts the user into them.

The next design review compares the same task across layouts, with identical source, commentary and type scale. Collect where a reader gets lost, what they keep closing and whether they trust the displayed range. Discard a direction if it depends on persistent explanatory chrome to work.
