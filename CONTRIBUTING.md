# Contributing

These rules apply to everyone who changes this repo: engineers and agents alike.

## Git worktree discipline

Every change happens in its own **worktree**: one ticket, one branch, one worktree. The primary checkout (the repo root) stays on `main` and is only used to create worktrees. The pre-commit hook refuses commits there.

### One-time setup, per clone

```sh
git config core.hooksPath .githooks
```

Done when `git config core.hooksPath` prints `.githooks`.

### Start a ticket

1. From the repo root: `git fetch origin`
2. Name the branch `<type>/<slug>`, where type is one of `feat`, `fix`, `docs`, `chore`, `refactor`, `test`. Put the issue number in the slug when there is one (`feat/42-cycle-log`).
3. `git worktree add .worktrees/<type>-<slug> -b <type>/<slug> origin/main`
   Branch off `origin/main` unless the ticket says to stack on another branch.
4. `cd .worktrees/<type>-<slug>`

`.worktrees/` is gitignored. Worktrees made by tooling elsewhere (such as Claude Code's `.claude/worktrees/`) are fine too; the rules below still apply.

### Step 0 before any git write

Before every commit, rebase, merge or push: `cd` to your worktree, then check that `git rev-parse --show-toplevel` prints your worktree's path. If it prints anything else, stop and find out why before writing.

### While working

- Stay in your own worktree. Another worktree is someone else's live work: read it if you need to, write to it never.
- A branch can be checked out in only one worktree. If `git worktree add` says the branch is already checked out, someone owns it: pick a new branch or ask them.
- Install dependencies and build inside your worktree; they are not shared.
- Docker is not required on your machine. Before pushing, run `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build && pnpm check:trackers`. The database tests (`pnpm db:test`) and the full Playwright suite (`pnpm test:e2e`) need local Supabase in Docker, so they run in CI; run them locally only if you have Docker.
- Changes reach `main` only through a merged PR (see `docs/agents/issue-tracker.md`).

### Finish a ticket

After the PR is merged or closed, from the repo root:

1. `git worktree remove .worktrees/<type>-<slug>`
2. `git branch -d <type>/<slug>`
3. `git worktree prune`

Done when `git worktree list` no longer shows the path and the local branch is gone.

`git worktree remove` refuses when the worktree has uncommitted or untracked changes. Treat that as a stop: commit the work or ask its owner. `--force` is for the owner of that work only.
