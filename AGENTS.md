## Git worktree discipline

- Every session that changes files works in its own worktree under `.worktrees/`, never the repo root or another ticket's worktree. The pre-commit hook (`.githooks/pre-commit`) refuses commits in the root checkout.
- Step 0 before any git write: `cd` to the worktree, then `git rev-parse --show-toplevel` must print the worktree path. Abort otherwise.
- Read `CONTRIBUTING.md` before creating or removing a worktree: naming, setup and cleanup live there.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-label vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
