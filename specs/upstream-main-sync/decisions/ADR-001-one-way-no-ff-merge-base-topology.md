# ADR-001: One-Way `--no-ff` Merge-Base Topology & Clean `main` Mirror

## Status
Accepted (Verified on `adhd-learning` @ `a0d4bd58`; `origin/main` @ `feda548a` merged via `--no-ff` `5f043beb`, local `main` fast-forwarded to `feda548a`)

## Context
`adhd-learning` has diverged by 18 commits (`0f4252e2..201a17e6`, including `T1`–`T12` ADHD harness slices, P2 closure, and the 103-file Antigravity-first-class purge) while upstream `origin/main` advanced by 2 commits (`118a4de7`, `feda548a`) touching 33 files. Syncing upstream changes cleanly now — and repeating that sync across future upstream releases without escalating merge pain — requires preserving Git's 3-way merge base while keeping `main` as an unpolluted mirror of upstream.

## Chosen
1. **True One-Way `--no-ff` Merge:** Fetch `origin/main` (`feda548a`), create isolated worktree `worktrees/exp-sync-main` on branch `sync/main-feda548a` from `adhd-learning`, and run `git merge --no-ff origin/main` so `feda548a` becomes an explicit second parent and advances the merge base from `0f4252e2` to `feda548a`.
2. **Clean `main` Mirror:** Never merge `adhd-learning` into `main`. Local `main` remains strictly a fast-forward mirror of `origin/main`.
3. **Explicit Conflict & Semantic Review:** Resolve textual conflicts (`components/chat.tsx`) and non-conflicting semantic intersections (`SessionStructureTab` vs `ADHD_REQ_013`) explicitly in reviewable commits without blanket merge strategies.

## Rejected
1. **One-Off `git cherry-pick` or Squash-Merge:** Leaves the merge base stuck at `0f4252e2`, guaranteeing repeated false conflicts on every future `origin/main -> adhd-learning` sync.
2. **Blanket `git merge -X ours` / `-X theirs` or `.gitattributes merge=ours`:** `-X ours` silently drops upstream fixes in shared files (`components/chat.tsx`, `src/server/chat-handler.ts`, `electron/main.cjs`), while `merge=ours` fails to fire on non-overlapping hunks and silently leaks retired surfaces.
3. **Rebasing `adhd-learning` onto `origin/main`:** Rewrites 18 already-pushed, spec-cited, audited commits (`0f4252e2..201a17e6`), invalidating SHA references in `specs/adhd-learnharness/`, `specs/antigravity-first-class/`, and `origin/adhd-learning`.

## Consequences
- Every future `origin/main -> adhd-learning` sync starts cleanly from `feda548a` rather than replaying `118a4de7` and `feda548a`.
- `git merge-base --is-ancestor feda548aa3cbadb89b4176761473bfbdc5df3584 HEAD` provides an O(1) mechanical proof of upstream ancestry.
- Merge commits keep `adhd-learning`'s first-parent history linear and auditable when `sync/main-feda548a` is merged post-audit.

## Trigger to Revisit
Revisit only if the project permanently forks away from upstream `origin/main` with no future upstream syncs planned.
