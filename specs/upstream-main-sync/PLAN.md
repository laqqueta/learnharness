# PLAN — One-Way Upstream Main Sync & Repeatable Guardrail Architecture (`[VERIFIED]`)

> **Status:** `[VERIFIED]` — Executed inside isolated worktree `worktrees/exp-sync-main` (`sync/main-feda548a` @ `6a4da2e4` off `adhd-learning` @ `201a17e6`, merging `origin/main` @ `feda548a`), merged into `adhd-learning` (`a0d4bd58`), verified across all 7 Oracle gates and independent hostile audit (`0` Must-Fix), and worktree removed.

---

## 1. Real-Load & Operational Profile

- **Monorepo Scale (Verified on Disk):** LearnHarness `0.9.3` (Next.js `^16.4.6` + React `^19.2.8` + Electron `^44.9.3` + TypeScript `^5.6.0` + plugin host); **491** root test files (`tests/*.test.{ts,tsx}`), **207** Flashcards plugin tests (`plugins/flashcards/tests/*.test.cjs`), **18** diverged commits on `adhd-learning` (`0f4252e2..201a17e6`), **103** purged retired-provider paths, and **2** upstream commits touching **33** paths (`0f4252e2..feda548a`).
- **Execution Environment:** Offline local/CI Node + Git execution with zero outbound network calls during sync verification/tests and zero leaked subprocesses (`agy`, `javac`/`java`, Next dev server).
- **Recurring Operational Load:** Every future `origin/main -> adhd-learning` sync risks three classes of silent escape:
  1. **Modify/Delete Resurrections:** Upstream edits to any of the 103 deleted retired-provider files trigger modify/delete conflicts or silent re-additions under naive merges.
  2. **Non-Conflicting Semantic Intersections:** Cleanly auto-merged upstream UI/server additions (exemplified directly in `118a4de7` by `SessionStructureTab` mounting into `<RightPanelRegion>` outside the T8 synthesis veil!) silently bypass locked ADHD or Antigravity invariants without producing a single git conflict marker.
  3. **Frozen-Zone / Import-Law Drift:** Upstream edits to `eslint.config.mjs`, `package.json`, `AGENTS.md`, or `plugins/*` can silently weaken import zones or inject retired-provider dependencies.

---

## 2. Three-Scale Reframing & Physical-Limit Floor

| Scale | Definition | Verdict |
| :--- | :--- | :--- |
| **Reasonable `[Banned]`** | Ad-hoc manual `git merge` resolving only textual conflict markers (`components/chat.tsx`) plus spot-checking a handful of tests (~10%–30% mechanized coverage; blind to non-conflicting semantic regressions like `SessionStructureTab` bypassing `ADHD_REQ_013`, retired-provider resurrections, and future syncs) | **BANNED** |
| **Ambitious (3x–10x)** | Full forensic audit of `0f4252e2..feda548a` plus a one-off post-merge verification runbook (100% current delta audited, but zero reusable automated guardrail gate and no mutation-proven ruler for future syncs) | Incomplete |
| **Delusional Bar (Target)** | **100% Total Systematization (`0%` unclassified delta, `0` silent invariant escapes, `>=10x` lower future-sync triage cost):** exhaustively classify all 2 upstream commits and 33 touched paths into the 5-bucket disposition matrix (catching `S-01` `SessionStructureTab` vs `ADHD_REQ_013` before a single line is merged), **AND** ship a zero-dependency executable Upstream Sync Guardrail Gate (`scripts/verify-upstream-sync.mjs` + `scripts/upstream-sync-manifest.json`) proven non-vacuous by 4 RED->GREEN Switch-Off / Hacker-Fixer mutation probes | **TARGET** |

### Physical-Limit Floor (Paper-Only)
- **100% Mechanizable Boundary:** Git merge-base ancestry (`is-ancestor`), textual & modify/delete conflict detection (`merge-tree`), 103-path tombstone resurrection scan, monotonic Zero-Residue regex scan across `src app components electron`, `eslint.config.mjs` 4-zone structural check, upstream-only unfreeze blob provenance check, protected spec-seam wiring checks, golden-fixture immutability, ESLint/TypeScript/build/standalone smoke, and deterministic test suites.
- **Irreducible Honest Floor:** Novel non-conflicting upstream UX/product semantics that genuinely contradict a locked `REQ-*` cannot be decided by static rules alone and must halt via `Pause-and-Ask` (exact mechanism that caught `S-01` -> `CL-01`), alongside the 4 pre-existing honest floors documented in [specs/adhd-learnharness/STRICT-VERDICTS.md](../adhd-learnharness/STRICT-VERDICTS.md) and [specs/antigravity-first-class/STRICT-VERDICTS.md](../antigravity-first-class/STRICT-VERDICTS.md).

---

## 3. Top-3 Banned Consensus Approaches

1. **Ad-Hoc Conflict-Marker Resolution + Prose Checklist:** Blind to non-conflicting upstream hunks that silently re-introduce retired providers, shift `chat-handler.ts`/`ui-stream.ts` ordering, bypass `adhd-pre-dispatch.ts`, or expose transcript content in sibling UI regions (`SessionStructureTab` during `synthesisLocked`).
2. **Blanket `git merge -X ours` / `-X theirs` or `.gitattributes merge=ours`:** `merge=ours` fires only on textual hunk overlap (allowing clean upstream hunks to resurrect retired surfaces), while `-X ours` silently drops upstream bug/security fixes in shared files (`components/chat.tsx`, `src/server/chat-handler.ts`, `src/server/stores.ts`, `electron/main.cjs`).
3. **One-Off `git cherry-pick` or Squash-Merge Without Merge-Base Ancestry:** Destroys Git's 3-way merge base (`0f4252e2 -> feda548a`), forcing every subsequent upstream sync to re-conflict over already-synced commits indefinitely (`ADR-001`).

---

## 4. Radical Deletion & Re-Purge Targets

- **Current Sync Delta (`0f4252e2..feda548a`):** **0** upstream-added or resurrected retired-provider files to delete (verified via full 33-path diff + retired-token scan).
- **Repeatable Future-Sync Re-Purge Protocol (`scripts/verify-upstream-sync.mjs`):** Permanently arms all **103** purged retired-provider paths as tombstones (`scripts/upstream-sync-manifest.json`) plus the 14-token monotonic Zero-Residue Purge Gate. Any future upstream commit that edits or resurrects a tombstoned file or adds a new retired provider triggers an immediate deterministic gate failure pointing directly to the exact files/lines to re-purge in an atomic deletion slice.

---

## 5. TRIZ / Inversion & Pure-Core / Shell Architecture

- **Inversion Applied:** Instead of trusting human memory during future merges to remember 39 requirements, 8 ADRs, 103 deleted paths, 14 banned tokens, and 4 ESLint import zones, invert verification into a **deterministic executable guardrail (`scripts/verify-upstream-sync.mjs`)** that reads a single static manifest (`scripts/upstream-sync-manifest.json`) and asserts every structural invariant in `<2s` offline, backed by mutation probes proving each detector actually fires.
- **Layer Boundary Compliance (`eslint.config.mjs` — Unmodified):**
  - `components/chat.tsx` (`T1`, `T2`): Browser shell imports ONLY `@/src/core` (`isTranscriptVeilActive` already imported at `L124`); zero server/store imports.
  - `scripts/verify-upstream-sync.mjs` & `scripts/upstream-sync-manifest.json` (`T3`): Plain Node ESM script using ONLY `node:fs`, `node:path`, `node:child_process`, `node:url` (zero third-party deps; outside app runtime bundle).
  - `tests/upstream-sync-guardrail.test.ts` & `tests/synthesis-gate.test.ts` (`T2`, `T4`): Deterministic offline Node test runner (`tsx --test`), using temp `mkdtemp` git repos for guardrail negative fixtures and linkedom/React static render for `SessionStructureTab` synthesis-veil assertions.

---

## 6. Dependency Justification Budget (`[VERIFIED]`)

| Package | Action | Rationale |
| :--- | :--- | :--- |
| New npm packages | **0 added** | Forbidden; upstream `0f4252e2..feda548a` adds zero deps (`mdast-util-from-markdown`, `mdast-util-math`, `micromark-extension-math` verified already installed in `node_modules`) |
| `scripts/verify-upstream-sync.mjs` | **Node stdlib only** | Uses `node:fs`, `node:path`, `node:child_process`, `node:url` (`git` + pure JS regex/tree walk — zero dependency even on `rg` inside the script, while Oracle Gate 2 also runs standalone `rg`) |

---

## 7. Worktree & CodeGraph Execution Lifecycle

1. **Isolated Worktree Creation (Conditional CodeGraph Bootstrap):**
   ```bash
   git worktree add worktrees/exp-sync-main -b sync/main-feda548a adhd-learning && { [ -d .codegraph ] && codegraph init --local-only worktrees/exp-sync-main || true; }
   ```
2. **Worktree CodeGraph Targeting:** Inside `worktrees/exp-sync-main`, pass `projectPath: "/home/jee/Projects/learnharness/worktrees/exp-sync-main"` on all `codegraph_*` MCP calls and run `codegraph affected <edited_files...> -q` inside `worktrees/exp-sync-main` after multi-file edits.
3. **Teardown (Only After Explicit User Sign-Off & Merge to `adhd-learning`):**
   ```bash
   [ -d worktrees/exp-sync-main/.codegraph ] && codegraph uninit --force worktrees/exp-sync-main
   git worktree remove worktrees/exp-sync-main
   ```

---

## 8. Execution Sequence & Pareto Checkpoints (`T1`–`T5`)

| Slice | Mapped `REQ-NNN` | Pareto Checkpoint | Primary Risk & Mitigation |
| :--- | :--- | :--- | :--- |
| `T1` | `REQ-001`, `REQ-002`, `REQ-004` | Clean `--no-ff` merge commit of `origin/main` (`feda548a`) in `worktrees/exp-sync-main`; `components/chat.tsx` conflict resolved; all new upstream Session Structure & phase-divider tests GREEN | Dropping `scrollClassName="relative"` or `data-synthesis-locked` attributes during conflict edit -> explicit negative assertions + `tests/chat-dev-render.test.tsx` & `tests/session-structure-panel.test.tsx` |
| `T2` | `REQ-003` | `SessionStructureTab`, `Structure` chip, shortcut, and `onJump` veiled/disabled under `synthesisLocked === true`; zero change when unlocked or `adhdMode === false` | Regressing `adhdMode === false` upstream behavior -> dual fixture testing both `initialAdhdMode: true` (locked & unlocked) and `initialAdhdMode: false` |
| `T3` | `REQ-005`–`REQ-009` | `scripts/verify-upstream-sync.mjs` + `scripts/upstream-sync-manifest.json` (103 tombstones, 14 monotonic tokens, 4 ESLint zones, unfreeze provenance, 6 protected seams, `AGENTS.md` + golden check) exit `0` | Brittle string matching on `eslint.config.mjs` or seams -> parse exact zone blocks & exported symbols cleanly; avoid false positives on comments |
| `T4` | `REQ-010` | `tests/upstream-sync-guardrail.test.ts` passes all negative temp-repo fixtures + all 4 Switch-Off / Hacker-Fixer mutation probes observed RED->GREEN | Vacuous guardrail passing despite sabotage -> mandatory 4-probe RED->GREEN transcript evidence before advancing to `T5` |
| `T5` | `REQ-011`, `REQ-012` | Full 7-gate Verification Oracle exit `0`, diff distillation clean, `doc-deltas.md` synced, independent read-only hostile audit `PASS` (`0` Must-Fix) | Stale `docs/plugin-api/` or hidden full-suite regression -> run full `npm run lint && npm run typecheck && npm test` + `npm run build` + standalone smoke post-final-edit |

---

## 9. Architecture Decision Records

- [ADR-001: One-Way `--no-ff` Merge-Base Topology & Clean `main` Mirror](./decisions/ADR-001-one-way-no-ff-merge-base-topology.md)
- [ADR-002: Synthesis-Lock Veil on Right-Panel Session Structure Tab](./decisions/ADR-002-synthesis-veil-on-session-structure-tab.md)
- [ADR-003: Zero-Dependency Executable Guardrail Gate & Tombstone Manifest](./decisions/ADR-003-executable-guardrail-gate-and-tombstone-manifest.md)
