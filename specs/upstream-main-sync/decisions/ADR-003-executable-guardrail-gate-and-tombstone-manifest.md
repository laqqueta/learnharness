# ADR-003: Zero-Dependency Executable Guardrail Gate & Tombstone Manifest

## Status
Accepted (Verified on `adhd-learning` @ `a0d4bd58`; Repeatable Upstream-Sync Guardrail Architecture)

## Context
Although `0f4252e2..feda548a` contains only 2 commits (33 files) with zero retired-provider modifications and zero frozen-zone edits, future upstream `origin/main` releases will touch shared server/UI/Electron files, potentially edit or resurrect any of the 103 purged retired-provider paths, introduce new retired-provider tokens or 3rd-party providers, alter `eslint.config.mjs` or `package.json`, or shift call order around `adhd-pre-dispatch.ts`, `ui-stream.ts`, `antigravity.ts`, and `stores.ts`. Relying on manual human checklists on every future sync guarantees silent invariant escapes and high triage overhead.

## Chosen
1. **Static Machine-Readable Manifest (`scripts/upstream-sync-manifest.json`):** Stores the exact 103 tombstoned paths (`0f4252e2..201a17e6`), the 14 monotonic Zero-Residue regex literals, the 4 purge scan roots (`src`, `app`, `components`, `electron`), the upstream-only unfreeze path list, the 6 protected spec seams, frozen `AGENTS.md` markers, and the golden-fixtures baseline ref (`201a17e6`).
2. **Zero-Dependency Node ESM Guardrail CLI (`scripts/verify-upstream-sync.mjs`):** Uses only Node built-ins (`node:fs`, `node:path`, `node:child_process`, `node:url`) to verify all 7 structural checks (`ancestry`, `tombstones`, `zero-residue`, `eslint-zones`, `unfreeze-provenance`, `protected-seams`, `agents-and-golden`) offline in `<2s`, exiting `0` on pass, `1` on violation, and `2` on invalid CLI/manifest.
3. **Mutation-Proven Ruler Verification (`T4`):** Backed by `tests/upstream-sync-guardrail.test.ts` (isolated temp-repo negative fixtures) and 4 mandatory RED->GREEN Switch-Off / Hacker-Fixer mutation probes (`M1`–`M4`).

## Rejected
1. **Prose-Only Post-Merge Runbook in Markdown:** Cannot execute in CI or catch silent regressions automatically; decays as soon as a contributor skips a manual check.
2. **Git `.gitattributes merge=ours` + Pre-Commit Shell One-Liner:** `.gitattributes merge=ours` misses non-overlapping upstream hunks and new files; an unversioned shell one-liner lacks structured JSON reporting, ESLint-zone structural checks, unfreeze provenance verification, and negative unit tests.
3. **Third-Party AST/Lint Plugin Package:** Violates the zero-new-npm-dependency constraint and adds maintenance/build-trace surface for checks that Node stdlib + `git` handle deterministically.

## Consequences
- Future `origin/main -> adhd-learning` syncs run one deterministic command (`node scripts/verify-upstream-sync.mjs --base origin/main`) immediately after `git merge --no-ff origin/main` to catch resurrections, token leaks, import-zone drift, unfreeze violations, and seam bypasses in seconds.
- Extending the manifest for future retired providers or new protected seams is a single monotonic JSON edit, automatically enforced on all subsequent syncs.

## Trigger to Revisit
Revisit if LearnHarness migrates off Node/ESM scripts or adopts a repository-wide CI workflow runner that subsumes custom verification scripts into a unified check binary.
