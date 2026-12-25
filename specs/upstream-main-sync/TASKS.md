# TASKS — Atomic Vertical Execution Slices (`[VERIFIED]`)

> **Status:** `[VERIFIED]` — Slices `T1`–`T5` executed in isolated worktree `worktrees/exp-sync-main` (`sync/main-feda548a`, commits `5f043beb`..`6a4da2e4`), merged into `adhd-learning` (`a0d4bd58`), verified across all 7 Oracle gates and independent hostile audit (`0` Must-Fix), and worktree removed.
> **Non-Weakening Rule:** Never weaken, delete, or `.skip` any surviving test across ADHD (`T1`–`T11`, `p2-closure`), Antigravity-first-class, Golden fixtures, Plugin API, Flashcards (`207/207`), or newly merged upstream Session Structure suites.

---

## Traceability Summary (`REQ-001` – `REQ-012`, Zero Orphans)

| Slice | Mapped `REQ-NNN` | Status | Vertical Outcome |
| :--- | :--- | :--- | :--- |
| `T1` | `REQ-001`, `REQ-002`, `REQ-004` | `[VERIFIED]` | Created `worktrees/exp-sync-main` (`sync/main-feda548a`), ran `git merge --no-ff origin/main` (`5f043beb`), resolved `components/chat.tsx` conflict preserving both upstream Session Structure/`scrollClassName` and ADHD TopBar/veil attributes, verified `docs/architecture.md` auto-merge and all 31 `ACCEPT_VERBATIM` files |
| `T2` | `REQ-003` | `[VERIFIED]` | Enforced screen-off synthesis veil on `SessionStructureTab` portal, `Structure` chip, `open-session-structure` shortcut, and `followStructure` when `initialAdhdMode && synthesisLocked` (`8e65c704`, `6a4da2e4`), plus deterministic regression fixtures in `tests/synthesis-gate.test.ts` |
| `T3` | `REQ-005`, `REQ-006`, `REQ-007`, `REQ-008`, `REQ-009` | `[VERIFIED]` | Authored zero-dependency `scripts/verify-upstream-sync.mjs` + `scripts/upstream-sync-manifest.json` (`c6118f6b`; 103 tombstones, 14 monotonic purge tokens, 4 ESLint import zones, unfreeze provenance, 6 protected spec seams, `AGENTS.md` + golden-data lock) |
| `T4` | `REQ-010` | `[VERIFIED]` | Authored `tests/upstream-sync-guardrail.test.ts` (`120f28d6`) covering positive & negative `mkdtemp` git fixtures, and executed all 4 mandatory RED->GREEN Switch-Off / Hacker-Fixer mutation probes (`M1`–`M4`) |
| `T5` | `REQ-011`, `REQ-012` | `[VERIFIED]` | Executed all 7 Verification Oracle gates (`lint`, `typecheck`, full `npm test`, `build`, Electron syntax, offline standalone smoke), applied diff distillation, synced `docs/development.md` (`c8afe42c`), passed independent read-only hostile audit (`Gemini Hydrogen (High)`, `0` Must-Fix), and merged into `adhd-learning` (`a0d4bd58`) |

---

### T1: Isolated Worktree Bootstrap & `--no-ff` Merge of `origin/main` (`feda548a`)

- **Mapped `REQ-NNN`:** `REQ-001`, `REQ-002`, `REQ-004` (`SPEC.md §1.2–1.3`, `ADR-001`)
- **Slice Type:** Merge-Base Sync & Conflict Resolution
- **Touched Files (inside `worktrees/exp-sync-main`):**
  - Merge `origin/main` (`feda548aa3cbadb89b4176761473bfbdc5df3584`) via `git merge --no-ff origin/main`
  - Resolve textual conflict in `components/chat.tsx` (`ConversationContent` `scrollClassName="relative"` + `transcriptColumnRef` `data-adhd-split-layout`, `data-synthesis-locked`, `aria-hidden`, blur classes) and verify merged TopBar order (`Plan`, `Structure`, `CoverageRing`, `Practice` tag when `kind === "practice"`, `MissionClock` + `Park Tangent` when `initialAdhdMode`, `PluginSessionTopBarActions`)
  - Verify auto-merged `docs/architecture.md` and all 31 `ACCEPT_VERBATIM` upstream paths (`app/globals.css`, `components/session-*.ts(x)`, `electron/right-panel-layout-codec.*`, `src/core/{keyboard,phases}.ts`, `docs/{keyboard,plugin-api/phases}.md`, `scripts/smoke-right-panel.mjs`, and 9 upstream test files)
- **Negative & Boundary Oracles:**
  1. **Zero conflict markers / empty diff leaks:** `rg -n "^(<<<<<<<|=======|>>>>>>>)" components/chat.tsx docs/architecture.md` yields zero matches; `git merge-base --is-ancestor feda548aa3cbadb89b4176761473bfbdc5df3584 HEAD` exits `0`.
  2. **Invalid / legacy phase-chip boundary:** `tests/chat-dev-render.test.tsx` proves zero `Probing|Planning|Teaching` phase label appears in teaching header while `Practice` retains its quiet tag and transcript `PhaseDivider` cuts stay intact.
  3. **Right-panel coexistence boundary:** `tests/right-panel-layout.test.ts` + `tests/parking-lot.test.ts` prove `["native-structure"]` v2 layout persistence and ephemeral `"native-parking-lot"` panel coexist with zero ID/codec collision.
- **Switch-Off Probe:** Temporarily drop `data-synthesis-locked={synthesisLocked ? "true" : undefined}` or `scrollClassName="relative"` in `components/chat.tsx` -> `tests/synthesis-gate.test.ts` / `git diff` boundary check MUST fail (RED); revert -> PASS (GREEN).
- **Acceptance Command (exit `0` inside `worktrees/exp-sync-main`):**
  ```bash
  git merge-base --is-ancestor feda548aa3cbadb89b4176761473bfbdc5df3584 HEAD && NODE_ENV=test npx tsx --test tests/chat-dev-render.test.tsx tests/plan-chip-toggle.test.tsx tests/render-phase-divider.test.tsx tests/right-panel-layout.test.ts tests/keyboard-layout-rebind.test.tsx tests/session-overview-model.test.ts tests/session-overview-navigation.test.tsx tests/session-overview-text.test.ts tests/session-structure-panel.test.tsx tests/parking-lot.test.ts tests/plugin-api-reference.test.ts && npm run lint
  ```
- **Rollback:** `git merge --abort` (pre-commit) or `git reset --hard 201a17e6` inside `worktrees/exp-sync-main`.

---

### T2: Screen-Off Synthesis Gate Veil on `SessionStructureTab` (`CL-01`)

- **Mapped `REQ-NNN`:** `REQ-003` (`SPEC.md §1.3 S-01`, `ADR-002`)
- **Slice Type:** Behavior Guard + Regression Tests
- **Touched Files (inside `worktrees/exp-sync-main`):**
  - Edit: `components/chat.tsx` (guard `Structure` chip `disabled={!surfaceTarget || synthesisLocked}`, guard `open-session-structure` shortcut and `followStructure` on `!synthesisLocked`, and inside the `structurePanel.root` portal render a locked screen-off placeholder `data-testid="session-structure-synthesis-veil"` with `role="status"` instead of `<SessionStructureTab>` whenever `synthesisLocked === true`; optionally extract a tiny pure helper or render branch testable directly without duplicating logic)
  - Edit: `tests/synthesis-gate.test.ts` (additive regression tests covering locked ADHD mode, unlocked ADHD mode, and `adhdMode === false` parity)
- **Negative & Boundary Oracles:**
  1. **Locked synthesis leak negative case (`initialAdhdMode: true`, `synthesisLocked: true`):** `data-testid="session-structure-chip"` is `disabled`, shortcut event is ignored, `followStructure` is a no-op, and portal content renders `data-testid="session-structure-synthesis-veil"` with zero transcript headings, tutor prose previews, learner messages, or questions leaked into the DOM.
  2. **Unlocked ADHD & default-off parity boundary (`synthesisLocked: false` or `initialAdhdMode: false`):** `data-testid="session-structure-synthesis-veil"` is absent and `<SessionStructureTab>` renders identically to upstream `118a4de7`.
  3. **Empty / practice session boundary (`kind: "practice"`):** `Structure` chip and portal remain unmounted regardless of `adhdMode`.
- **Switch-Off Probe:** Temporarily remove the `synthesisLocked` portal branch in `components/chat.tsx` so `<SessionStructureTab>` renders raw outline entries while `synthesisLocked === true` -> new `tests/synthesis-gate.test.ts` veil assertion MUST fail (RED); revert -> PASS (GREEN).
- **Acceptance Command (exit `0` inside `worktrees/exp-sync-main`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/synthesis-gate.test.ts tests/session-structure-panel.test.tsx tests/chat-dev-render.test.tsx && npm run lint
  ```
- **Rollback:** `git checkout -- components/chat.tsx tests/synthesis-gate.test.ts`.

---

### T3: Zero-Dependency Upstream Sync Guardrail Gate & 103-Path Tombstone Manifest

- **Mapped `REQ-NNN`:** `REQ-005`, `REQ-006`, `REQ-007`, `REQ-008`, `REQ-009` (`SPEC.md §3`, `ADR-003`)
- **Slice Type:** Executable Verification Infrastructure (zero new dependencies)
- **Touched Files (inside `worktrees/exp-sync-main`):**
  - Create: `scripts/upstream-sync-manifest.json` (version `1`, exact 103 tombstoned paths from `git diff --diff-filter=D --name-only 0f4252e2..201a17e6`, 14 monotonic retired-token patterns, 4 purge scan roots, upstream-only unfreeze path list, 6 protected spec seams, frozen `AGENTS.md` markers, golden-fixtures baseline ref `201a17e6`)
  - Create: `scripts/verify-upstream-sync.mjs` (zero-dependency Node ESM CLI supporting `--base`, `--pre-sync`, `--root`, `--json`; checks `ancestry`, `tombstones`, `zero-residue`, `eslint-zones`, `unfreeze-provenance`, `protected-seams`, `agents-and-golden`; exits `0` on pass, `1` on violation, `2` on invalid CLI/manifest)
- **Negative & Boundary Oracles:**
  1. **Malformed manifest / invalid CLI flags boundary:** Running `node scripts/verify-upstream-sync.mjs --base ""` or passing a corrupted/missing manifest exits `2` with explicit diagnostic (never silent `0`).
  2. **Monotonicity floor check:** Manifest containing `<103` tombstones or missing any of the 14 baseline retired tokens fails validation with exit `2`.
  3. **Live repo clean check:** Running `node scripts/verify-upstream-sync.mjs --base origin/main` inside `worktrees/exp-sync-main` exits `0` with all 7 check IDs reporting `ok: true` and `violations: []`.
- **Switch-Off Probe:** Temporarily drop one required zone assertion (e.g., `./src/core` forbidden imports) from `scripts/verify-upstream-sync.mjs` -> `T4` ESLint-zone negative fixture MUST fail to catch weakened `eslint.config.mjs` (proved in `T4`); immediately verify against live `node scripts/verify-upstream-sync.mjs --base origin/main --json`.
- **Acceptance Command (exit `0` inside `worktrees/exp-sync-main`):**
  ```bash
  node --check scripts/verify-upstream-sync.mjs && node scripts/verify-upstream-sync.mjs --base origin/main --json
  ```
- **Rollback:** `rm -f scripts/verify-upstream-sync.mjs scripts/upstream-sync-manifest.json`.

---

### T4: Guardrail Negative Test Suite & 4 Mandatory Ruler Red-Team Switch-Off Probes

- **Mapped `REQ-NNN`:** `REQ-010` (`STRICT-VERDICTS.md §3`, `ADR-003`)
- **Slice Type:** Test Harness & Mutation-Proven Ruler Verification
- **Touched Files (inside `worktrees/exp-sync-main`):**
  - Create: `tests/upstream-sync-guardrail.test.ts` (isolated `mkdtemp` git fixture tests verifying every single guardrail failure mode: non-ancestor `--base`, resurrected tombstoned file both tracked and untracked, retired token injected in `src/`, weakened `eslint.config.mjs` zone, local non-upstream mutation to an unfreeze-zone file `package.json`, removed `adhd-pre-dispatch` seam call, altered `AGENTS.md` frozen marker, mutated `tests/fixtures/golden-data/` file, and malformed manifest exit `2`)
- **Negative & Boundary Oracles:**
  1. **Zero false negatives across all 7 check IDs:** Every negative temp-repo fixture exits `1` with the exact failing `check.id` in `--json` output and zero mutations to the real workspace.
  2. **Empty/untracked resurrection boundary:** An untracked file created at a tombstoned path (e.g., `src/server/claude-code.ts`) is caught even before `git add`.
  3. **Hacker-Fixer / Switch-Off Live Probes (4 mandatory temporary sabotages inside `worktrees/exp-sync-main`, each confirmed RED -> reverted -> GREEN):**
     - **Probe M1 (Tombstone Resurrection):** Create empty `src/server/claude-code.ts` -> `node scripts/verify-upstream-sync.mjs --base origin/main` exits `1` (`tombstones`) -> delete -> exits `0`.
     - **Probe M2 (Zero-Residue Token Leak):** Append `// probe: claude-code` to `src/server/stores.ts` -> exits `1` (`zero-residue`) -> revert -> exits `0`.
     - **Probe M3 (ESLint Zone Weakening):** Remove `./src/core` zone from `eslint.config.mjs` -> exits `1` (`eslint-zones`) -> revert -> exits `0`.
     - **Probe M4 (Spec-Seam Bypass):** Comment out `adhd-pre-dispatch` gate call in `src/server/chat-handler.ts` -> exits `1` (`protected-seams`) AND `tests/p2-closure.test.ts` fails -> revert -> both exit `0`.
- **Switch-Off Probe:** Temporarily short-circuit `checkTombstones` in `scripts/verify-upstream-sync.mjs` to return `{ ok: true, violations: [] }` -> `tests/upstream-sync-guardrail.test.ts` tombstone test MUST fail (RED); revert -> PASS (GREEN).
- **Acceptance Command (exit `0` inside `worktrees/exp-sync-main`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/upstream-sync-guardrail.test.ts && node scripts/verify-upstream-sync.mjs --base origin/main
  ```
- **Rollback:** `rm -f tests/upstream-sync-guardrail.test.ts`.

---

### T5: Full Verification Oracle, Diff Distillation, Doc-Delta Sync & Independent Hostile Audit

- **Mapped `REQ-NNN`:** `REQ-011`, `REQ-012` (`STRICT-VERDICTS.md §4`, `doc-deltas.md`)
- **Slice Type:** End-to-End Verification, Documentation Sync & Audit Gate
- **Touched Files (inside `worktrees/exp-sync-main`):**
  - Apply queued additive doc updates from [doc-deltas.md](./doc-deltas.md) (`docs/development.md` / `docs/architecture.md` pointer for `scripts/verify-upstream-sync.mjs` only if needed; keep `AGENTS.md` frozen blocks byte-identical)
  - Run diff distillation across `201a17e6..HEAD` (remove any stray debug comments, dead helpers, or TODOs)
  - Update `specs/upstream-main-sync/` statuses from `[PROPOSED]` to `[VERIFIED]` only after every Oracle gate and independent hostile audit passes
- **Negative & Boundary Oracles:**
  1. **Zero regressions across full test surface:** All 7 Oracle gates in `STRICT-VERDICTS.md §4` exit `0` with `0` failures and `0` newly skipped tests (including `207/207` Flashcards and offline `.next/standalone` smoke with `0` network/spawn attempts).
  2. **Golden fixture & secret hygiene boundary:** `git diff --name-only 201a17e6..HEAD -- tests/fixtures/golden-data` produces empty stdout; `git status --short` shows zero untracked `.env*`/`*-credentials.json*`/`data/` files.
  3. **Independent Hostile Audit:** Read-only audit subagent (distinct model if available; disclose same-family bias if applicable) scores `PASS` (`0` Must-Fix / P0 / P1) across diff, security, tests, scope, and spec traceability before requesting human sign-off to merge `sync/main-feda548a` into `adhd-learning`.
- **Switch-Off Probe:** Run Probe M1 or M2 against the final pre-audit commit to prove the full Verification Oracle catches regressions end-to-end (RED), then revert and re-run Gates 1–7 to GREEN.
- **Acceptance Command (exit `0` inside `worktrees/exp-sync-main`):**
  ```bash
  git merge-base --is-ancestor feda548aa3cbadb89b4176761473bfbdc5df3584 HEAD && ! rg -n "claude-code|chatgpt|github-copilot|xai-subscription|custom-provider|CUSTOM_OPENAI_API_KEY|openrouter|openai-codex|bedrock-converse-stream|anthropic-messages|google-generative-ai|builtinProviders|OPENAI_API_KEY|GROQ_API_KEY" src app components electron && node scripts/verify-upstream-sync.mjs --base origin/main && npm run lint && npm run typecheck && npm test && node --test plugins/flashcards/tests/*.test.cjs && npm run build && node --check electron/*.cjs && node scripts/smoke-provider-runtime.mjs --standalone .next/standalone
  ```
- **Rollback:** `git checkout -- docs/` (for doc deltas) or tear down `worktrees/exp-sync-main` cleanly (`codegraph uninit --force worktrees/exp-sync-main && git worktree remove worktrees/exp-sync-main`) leaving `adhd-learning` @ `201a17e6` and `main` @ `0f4252e2` untouched.
