# Contributing

This guide covers how engineers and agents work together on FORHER, from your first clone to a merged PR. The rules are the same for both.

The short version: every piece of work is a GitHub issue, every issue gets its own branch in its own worktree, and every change reaches `main` through a reviewed PR.

1. [Set up, once per clone](#1-set-up-once-per-clone)
2. [Learn the domain](#2-learn-the-domain)
3. [Pick a ticket](#3-pick-a-ticket)
4. [Start a worktree](#4-start-a-worktree)
5. [Do the work](#5-do-the-work)
6. [Open a PR](#6-open-a-pr)
7. [Review and merge](#7-review-and-merge)
8. [Clean up](#8-clean-up)
9. [Raise new work or a new decision](#9-raise-new-work-or-a-new-decision)

## 1. Set up, once per clone

1. Ask the repo owner to add you as a collaborator on `praisel-ekpenyong/ForHer`, and accept the invite.
2. Install `git` and the GitHub CLI, then run `gh auth login`.
3. Clone the repo and turn on the repo's hooks:

   ```sh
   git clone https://github.com/praisel-ekpenyong/ForHer.git
   cd ForHer
   git config core.hooksPath .githooks
   ```

Done when `git config core.hooksPath` prints `.githooks` and `gh issue list` shows the tickets.

The repo root you just cloned is the **primary checkout**. It stays on `main` and you only use it to create worktrees (step 4). The pre-commit hook refuses commits there.

## 2. Learn the domain

Read these before your first ticket, and the relevant parts again before each one:

- `docs/spec-v1.md`: what v1 is, for whom, and why. Tickets #1–#20 come from it.
- `GLOSSARY.md`: the project's words. Use them exactly, in code, tests, issues and PRs: a **Log**, a **Support Request**, a **Circle Member**, never a synonym.
- `docs/adr/`: decisions already made, such as wellness only with no diagnosis (ADR-0002) and no sexual-health data (ADR-0007). Read every ADR that touches your ticket.

If your work would go against an ADR, stop and raise it on the issue before writing code (see step 9).

## 3. Pick a ticket

Tickets are GitHub issues. Their labels say who should build them:

| Label             | Meaning                                                          |
| ----------------- | ---------------------------------------------------------------- |
| `needs-triage`    | New; the owner has not looked at it yet. Don't start it.         |
| `needs-info`      | Waiting on the reporter. Don't start it.                         |
| `ready-for-human` | Needs a person: device tests, judgement calls, accounts, money.  |
| `ready-for-agent` | Fully specified; an agent can build it, or a person can drive one. |
| `wontfix`         | Closed; won't be built.                                          |

A ticket is free to take when it is open, labelled `ready-for-human` or `ready-for-agent`, has no assignee, and every ticket it is **blocked by** is closed. Blockers show in the issue's sidebar under Relationships. Lower numbers come first: #1 (the walking skeleton) blocks most others.

```sh
gh issue list --state open --label ready-for-agent --search "no:assignee"
gh issue view <number>
```

Claim it before you write anything:

```sh
gh issue edit <number> --add-assignee @me
```

Done when the issue shows you as assignee. If someone else is already assigned, pick another ticket or talk to them on the issue.

## 4. Start a worktree

One ticket, one branch, one worktree. From the primary checkout:

1. `git fetch origin`
2. Name the branch `<type>/<number>-<slug>`, where type is one of `feat`, `fix`, `docs`, `chore`, `refactor` or `test` (for example `feat/5-offline-logging`). Work with no ticket drops the number.
3. `git worktree add .worktrees/<type>-<number>-<slug> -b <type>/<number>-<slug> origin/main`
   Branch off `origin/main` unless the ticket says to stack on another branch.
4. `cd .worktrees/<type>-<number>-<slug>`

Done when `git worktree list` shows the new path on the new branch.

`.worktrees/` is gitignored. Worktrees made by tooling elsewhere (such as Claude Code's `.claude/worktrees/`) are fine too; the rules below still apply.

## 5. Do the work

**Step 0 before any git write.** Before every commit, rebase, merge or push: `cd` to your worktree, then check that `git rev-parse --show-toplevel` prints your worktree's path. If it prints anything else, stop and find out why.

While you work:

- **Build to the acceptance criteria.** Each ticket ends with a checklist. The ticket is done when every box is true and each one has a test where it can.
- **Stay in your own worktree.** Another worktree is someone else's live work: read it if you need to, write to it never. A branch can be checked out in only one worktree; if `git worktree add` says it is already checked out, someone owns it.
- **Install and build inside your worktree.** Dependencies and build output are not shared. The build, test and lint commands arrive with the walking skeleton (#1); this section will list them then.
- **Commit small, in the imperative**, as in the existing history: `Add offline outbox for Logs`, not `added stuff`.
- **Keep up with `main`** when it moves under you:

  ```sh
  git fetch origin
  git rebase origin/main
  git push --force-with-lease
  ```

  Only rebase your own branch. `--force-with-lease` refuses to overwrite pushes you haven't seen.

- **If you get stuck or the ticket is wrong**, comment on the issue. Questions and changes of scope belong there, where the next person will find them.

## 6. Open a PR

From your worktree, after step 0:

```sh
git push -u origin HEAD
gh pr create --base main --fill
```

Then edit the PR description so it has:

- `Closes #<number>` on its own line, so merging closes the ticket.
- What changed and why, in a few lines.
- How you tested it, including any manual checks on a phone.
- Any acceptance criterion you could not meet, and why.

Done when the PR is open, linked to the issue, and its checks (once CI exists) are green.

## 7. Review and merge

- Every PR gets at least one approving review from someone other than its author. A PR written by an agent counts as authored by the person who drove it.
- The reviewer checks the change against the ticket's acceptance criteria, the glossary and the ADRs, not just the code style.
- The author answers every comment, with a change or a reply, then asks for another look.
- The author merges once approved, using **Create a merge commit**, which keeps the history as it is now. Then delete the branch on GitHub with the button on the merged PR.

## 8. Clean up

After the PR is merged or closed, from the primary checkout:

```sh
git switch main && git pull --ff-only
git worktree remove .worktrees/<type>-<number>-<slug>
git branch -d <type>/<number>-<slug>
git worktree prune
```

Done when `git worktree list` no longer shows the path and the local branch is gone.

`git worktree remove` refuses when the worktree has uncommitted or untracked changes. Treat that as a stop: commit the work or ask its owner. `--force` is for the owner of that work only.

## 9. Raise new work or a new decision

- **A bug or an idea:** open an issue with what you saw or want, and why. Label it `needs-triage`; the owner sorts it into one of the labels above.
- **A new or changed decision:** add an ADR to `docs/adr/` with the next number (`0009-...`), saying what was decided and why. If it replaces an older ADR, say so in both. Land it through a PR like any other change.
- **A new domain word:** add it to `GLOSSARY.md` in the same PR that starts using it.

## Working with agents

Agents follow this guide plus `AGENTS.md`, which sets their hard rules and points to how they use the issue tracker and labels (`docs/agents/`). When you hand a `ready-for-agent` ticket to an agent, you are its author for review purposes: read the diff before you ask for a review.
