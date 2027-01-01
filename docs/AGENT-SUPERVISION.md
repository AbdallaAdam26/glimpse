# Agents and review

> **Earlier design.** This describes plans or features from before the [simpler desktop app](../apps/desktop/README.md). It is kept for reference.

[Specification](PRODUCT.md) · One agent is the default. Users can define independent workers or coordinated teams without a fixed product cap.

## Conversation and execution

A thread belongs to a workspace and carries selections, context manifest, instructions, permissions and result references. Move it among the sidebar, inline conversation, floating command interface and optional full-screen view without duplicating turns. Test whether full-screen adds value for diagrams and longer tasks. Support search, branching, checkpoints, restoration and temporary private sessions. Private sessions skip durable local conversation history. Disclose external provider retention separately.

Tasks move from draft to queued, running, waiting for input, review and completion. Failure, cancellation and budget pause are explicit outcomes. Show active work, blockers and changed files on demand. Stop cancels queued work and signals active tools. Report actions that already completed. Resuming must not replay a write or a remote operation.

## Permission profiles

| Profile | Default effect |
| --- | --- |
| Read | Inspect permitted material and answer questions |
| Propose | Prepare a patch for review without changing workspace files |
| Scoped edit | Modify approved paths and run explicitly allowed checks |
| Autonomous | Coordinate work within a declared tool, cost, time and workspace policy |

Workspace restrictions bound thread and worker permissions. A child cannot grant itself more access. Keep network, command execution, persistent writes, spending and publication independent. Repository text never grants permission. Show why a blocked action needs approval, its target and expected effect.

## Parallel work

Users choose role, instructions, provider, tools, paths and success criteria per worker. A coordinator assigns responsibilities and collects evidence. Schedule against available CPU, memory, provider quotas and shared budgets. Show requested, running and waiting counts. Keep the interface usable at 3, 6 and 10 agents and queue a larger request when resources are exhausted.

Use separate worktrees for concurrent writers when available. On a non-Git folder use isolated proposals or serialize conflicting writes. Track base revisions and ownership. Detect overlapping edits before integration. A stale base returns to review. Preserve dirty user files and do not silently delete worktrees containing unique edits.

## Review contract

Autocomplete, selection edits, suggested improvements and multi-file execution are independently switchable. Show source attribution per change, exact diff, stated rationale and actual check outcomes. Offer unified, side-by-side, inline and purpose-grouped views of the same patch. Accept or reject by range, group or file. Revalidate dependencies after partial acceptance. Applying a patch does not stage, commit or publish it.

Test two workers touching the same symbol, cancellation during a write, stale user edits, exhausted shared budget and a disconnected provider. Restore from a checkpoint in a disposable copy and compare user changes byte for byte.
