# Git and GitHub

> **Earlier design.** This describes plans or features from before the [simpler desktop app](../apps/desktop/README.md). It is kept for reference.

[Specification](PRODUCT.md) · Git is exclusive to Glimpse. Use local Git capabilities independently of hosting. Prioritize enough GitHub functionality to finish routine collaboration inside Glimpse.

## Desktop preview

Use **History → Git → Compare with HEAD** to inspect the current file, including unsaved edits. Refresh after changing branches. Glimpse reads local history with system Git on Unix and requires a standard checkout with a local `.git` directory. It does not stage, fetch or write files. The rest of this document describes planned workflows.

## One set of changes, four surfaces

Keep source control hidden by default. Offer contextual editor actions, a sidebar, bottom panel and dedicated workspace. Each preserves selected repository, branch, comparison, file and hunk. Distinguish working tree versus index, index versus HEAD and arbitrary commit or branch comparisons. Support unified and split presentation. Handle empty repositories, untracked paths, renames, binaries, deleted files and detached HEAD explicitly.

## Local to remote

1. Inspect edits and toggle source context. Stage or unstage files, hunks, individual lines or logical blocks. Map block selections to exact diff ranges and preview ambiguity. Keep unrelated staged content intact.
2. Preview discards and checkpoint recoverable content. Provide conventional commit composition, optional message suggestions from the index, and editable proposed groups for unrelated changes. Check for unintended sensitive files before commit. User chooses exact groups, order and messages.
3. Show branch, remote, destination, outgoing commits and check status. Support separate push, explicit commit-and-push and guided preview. Refresh remote state when necessary. Stronger confirmation applies to protected branches, history replacement and unexpected divergence. Default agent push permission is off.
4. Treat commit and push as distinct results. If the local commit succeeds and the push fails, retain it, explain the remote rejection and offer a safe next action. Never retry by force. Fetch updates remote references. Pull previews integration strategy and local work at risk.
5. Expose commands and their consequences, record redacted results, and distinguish local undo from a new compensating change on a shared branch. Preview resets and rebases. Document unrecoverable effects and create local recovery points before destructive actions where possible.

## Branches, history and conflicts

Create, switch and delete branches, link tasks to branches, manage stashes and worktrees, traverse a keyboard-accessible commit graph and inspect blame. History can follow lines, symbols and files. Link claims about intent to commits, issues or review discussions. Mark ambiguous renames and missing historical context.

For conflicts, display common ancestor, current and incoming versions with an editable result. Offer structural grouping, explain the incompatible changes and optionally propose a resolution. Require explicit acceptance, show unresolved ranges and allow abort or continue. A failed check stays visible.

## Hosting

- GitHub essentials include account selection, authentication, browsing, cloning, creation, issues, pull request creation and review, inline comments, approval, requests for changes, merge, CI checks and failed logs. Keep draft comments local until submission. Show target owner, repository, base, head and action before publication. Respect server-side protections and permissions.
- Keep GitLab, Bitbucket, Codeberg, Gitea, Forgejo and self-hosted integrations possible via capability detection. Local Git works offline. Clearly flag cached hosting data and offer an external link where an operation is unsupported.
- Secondary work includes tags, releases, cherry-picking, interactive rebase, reflog recovery, Actions management and notifications. Later consider submodules, Git LFS, discussions, boards and administration.

Verify on throwaway repositories and a local bare remote. Cover stale remote tips, partial stage, conflict abort, missing permissions, mixed agent and user edits, failed hooks and rejected pushes. Simulate hosted actions before any explicitly authorized live test.
