# SPEC — One-Way Upstream Main Sync & Repeatable Guardrail Architecture (`[VERIFIED]`)

> **Status:** `[VERIFIED]` — Implemented and verified on `sync/main-feda548a` (`5f043beb`..`6a4da2e4`, base `adhd-learning` @ `201a17e6`, upstream `origin/main` @ `feda548a`, prior merge base `0f4252e2`), merged into `adhd-learning` (`a0d4bd58`), with local `main` fast-forwarded to `feda548a` and `worktrees/exp-sync-main` cleanly removed.
> **Intake Mode:** `BROWNFIELD/AUDIT` on LearnHarness (`0.9.3`, Next.js `^16.4.6`, React `^19.2.8`, Electron `^44.9.3`, TypeScript `^5.6.0`, `@earendil-works/pi-ai` `1.10.0`).
> **Human-Locked Decisions:**
> 1. **One-Way Topology & Branch Roles:** Strictly one-way `origin/main` (`feda548a`) -> `adhd-learning` via true `--no-ff` merge (`git merge --no-ff origin/main` inside isolated `worktrees/exp-sync-main` on branch `sync/main-feda548a`). Preserve local `main` (`0f4252e2`) as a clean upstream mirror (never merge `adhd-learning` into `main`).
> 2. **Strict Spec Precedence:** Preserve all 39 existing requirements and 8 ADRs across [specs/adhd-learnharness/SPEC.md](../adhd-learnharness/SPEC.md) (`ADHD_REQ_001`–`ADHD_REQ_024`, `T1`–`T12`, `ADR-001`–`ADR-005`) and [specs/antigravity-first-class/SPEC.md](../antigravity-first-class/SPEC.md) (`AG_REQ_001`–`AG_REQ_015`, `T1`–`T8`, `ADR-001`–`ADR-003`). *(Cross-spec shorthand: `ADHD_REQ_NNN` and `AG_REQ_NNN` refer to the respective closed specs' requirements; `REQ-001`–`REQ-012` belong to this spec.)*
> 3. **Session Structure Under Synthesis Lock (`CL-01`):** Veil and disable the new right-panel Session Structure tab while `synthesisLocked === true` (disable `Structure` chip & `open-session-structure` shortcut, suppress `onJump`, replace portal outline with a screen-off lock notice; zero behavior change when unlocked or `adhdMode === false`).

---

## 1. Forensic Baseline (`BROWNFIELD/AUDIT`, Verified Against Disk & Git)

### 1.1 Verified Branch Topology & Scale
- **Merge Base:** `0f4252e283bce5b37b1f91fe8e6f505287e307d5` (`git merge-base origin/main adhd-learning`).
- **Local `main`:** `0f4252e283bce5b37b1f91fe8e6f505287e307d5` (clean upstream mirror, untouched).
- **Upstream `origin/main`:** `feda548aa3cbadb89b4176761473bfbdc5df3584` (**2 commits**, **33 distinct paths**: `25` modified, `8` added, `0` deleted).
  1. `118a4de721744c1fee5a616bf99232285940fdaf` — `Add a chronological Session Structure panel (#1706)` (`26 files changed, +1279/-51`).
  2. `feda548aa3cbadb89b4176761473bfbdc5df3584` — `Remove the phase label from the session top bar (#1707)` (`9 files changed, +61/-138`).
- **Local `adhd-learning` (`HEAD`):** `201a17e6b170e6a92277119e9abb67a9894adee9` (**18 diverged commits** since `0f4252e2`, **103 deleted retired-provider paths**, **491** root test files `tests/*.test.{ts,tsx}`, clean working tree).
- **Simulated 3-Way Merge (`git merge-tree --write-tree --name-only adhd-learning origin/main`):**
  - Exit `1`, merged tree `b0c0d3bc3b828be6da8ad00423173ae7a7b33467`.
  - **1 textual conflict:** `components/chat.tsx` (`L2436–L2449` in merged tree `b0c0d3bc`: `<ConversationContent>` `scrollClassName="relative"` vs. `transcriptColumnRef` ADHD split-layout & synthesis-lock veil attributes).
  - **1 auto-merged intersecting path:** `docs/architecture.md` (adds `**Session structure**` paragraph at `L91` cleanly).
  - **0 sensitive/frozen paths touched:** Empty diff on `package.json`, `package-lock.json`, `eslint.config.mjs`, `AGENTS.md`, `.gitignore`, `plugins/drawing-pad`, `plugins/coding-questions`, and `src/agent/antigravity`.
  - **0 modify/delete resurrections** of the 103 purged retired-provider paths and **0 retired-provider tokens** added to `src/`, `app/`, `components/`, or `electron/`.

### 1.2 Exhaustive 5-Bucket Commit & Path Disposition Matrix (`2/2` Commits, `33/33` Paths — `0` Unclassified)

| Bucket | Count (`0f4252e2..feda548a`) | Policy Semantics |
| :--- | ---: | :--- |
| `ACCEPT_VERBATIM` | **31** | Clean non-conflicting upstream file with zero spec/import-zone/retired-surface violations |
| `MERGE_WITH_SPEC_INVARIANTS` | **2** | Intersecting file requiring deterministic merge preserving both upstream functionality and locked ADHD/Antigravity invariants |
| `DROP_RETIRED_SURFACE` | **0** | Upstream additions/edits/resurrections touching retired providers or retired dictation engines (armed via tombstone + purge gate for future syncs) |
| `UPSTREAM_UNFREEZE_VERIFIED` | **0** | Strictly upstream-originated edits to frozen zones (`package*.json`, `eslint.config.mjs`, `plugins/{drawing-pad,coding-questions}/**`) verified clean (armed for future syncs) |
| `ESCALATE_REQ_CONFLICT` | **0** | Unresolved requirement contradictions (`components/chat.tsx` `SessionStructureTab` vs `ADHD_REQ_013` resolved via human lock `CL-01` -> `MERGE_WITH_SPEC_INVARIANTS`) |

| # | Path | Commits | Status | Disposition Bucket | Verification Rationale |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `app/globals.css` | `118a4de7` | `M` | `ACCEPT_VERBATIM` | Adds `.lh-structure-markdown`, `.lh-structure-plan-box`, `.lh-source-highlight`; 0 selector collision with ADHD/Antigravity styles |
| 2 | `components/chat.tsx` | `118a4de7`, `feda548a` | `M` | `MERGE_WITH_SPEC_INVARIANTS` | 1 textual conflict (`ConversationContent` vs `transcriptColumnRef` veil) + TopBar composition + `CL-01` synthesis-lock veil on `SessionStructureTab` |
| 3 | `components/citation-source.ts` | `118a4de7` | `M` | `ACCEPT_VERBATIM` | Delegates message jump to `jumpToSessionTarget`; 0 conflict |
| 4 | `components/extraction-coverage.tsx` | `feda548a` | `M` | `ACCEPT_VERBATIM` | JSDoc comment removing `PhaseChip` mention |
| 5 | `components/keyboard-shortcuts.tsx` | `118a4de7` | `M` | `ACCEPT_VERBATIM` | Handles `open-session-structure` custom event; zero collision with ADHD `Alt+P` |
| 6 | `components/phase-divider.tsx` | `feda548a` | `M` | `ACCEPT_VERBATIM` | Removes `PhaseChip`; CodeGraph verified only 2 callers (`components/chat.tsx:142`, `tests/render-phase-divider.test.tsx:1,15`), both updated |
| 7 | `components/right-panel-state.ts` | `118a4de7` | `M` | `ACCEPT_VERBATIM` | Adds optional `focusContent?(): boolean` on `RightPanelEntry`; compatible with `native-parking-lot` |
| 8 | `components/right-panel-tabs.tsx` | `118a4de7` | `M` | `ACCEPT_VERBATIM` | Optional `ArrowDown` -> `entry.focusContent?.()`; safe no-op for `native-parking-lot` |
| 9 | `components/session-navigation.tsx` | `118a4de7` | `M` | `ACCEPT_VERBATIM` | Adds `jumpToSessionTarget` & `resolveOverviewTarget`; graceful fallback to `row` under `CuePresenter` |
| 10 | `components/session-overview-model.ts` | `118a4de7` | `A` | `ACCEPT_VERBATIM` | Imports only `@/src/core` + local siblings (`eslint.config.mjs` compliant); all `@/src/core` exports verified present |
| 11 | `components/session-overview-plan.ts` | `118a4de7` | `A` | `ACCEPT_VERBATIM` | Imports only `@/src/core` + `./transcript-rows`; pure client logic |
| 12 | `components/session-overview-text.ts` | `118a4de7` | `A` | `ACCEPT_VERBATIM` | Uses `mdast-util-from-markdown`, `mdast-util-math`, `micromark-extension-math` (all 3 verified in `node_modules`) + `@/src/core` |
| 13 | `components/session-structure-panel.tsx` | `118a4de7` | `A` | `ACCEPT_VERBATIM` | Mounts `["native-structure"]` in `[data-right-panel-mounts]`; disjoint from `native-parking-lot` (`state.add`) |
| 14 | `components/transcript-entry.tsx` | `118a4de7` | `M` | `ACCEPT_VERBATIM` | Exports `transcriptLearnerSurfaceClass` |
| 15 | `components/transcript-flow.tsx` | `118a4de7` | `M` | `ACCEPT_VERBATIM` | Adds optional `overviewId?: string` + `data-session-overview-entry` |
| 16 | `components/transcript-rows.ts` | `118a4de7` | `M` | `ACCEPT_VERBATIM` | Adds `transcriptTeachingCut` reusing `teachStepIndex` from `@/src/core` |
| 17 | `docs/architecture.md` | `118a4de7` | `M` | `MERGE_WITH_SPEC_INVARIANTS` | Touched by both branches; auto-merges cleanly at `L91`, verified non-contradictory with ADHD & Antigravity sections |
| 18 | `docs/keyboard.md` | `118a4de7` | `M` | `ACCEPT_VERBATIM` | Documents `Open Session Structure` shortcut and outline navigation |
| 19 | `docs/plugin-api/phases.md` | `feda548a` | `M` | `ACCEPT_VERBATIM` | Mirrors 1-line `Phase3` JSDoc change in `src/core/phases.ts` (`tests/plugin-api-reference.test.ts` parity) |
| 20 | `electron/right-panel-layout-codec.cjs` | `118a4de7` | `M` | `ACCEPT_VERBATIM` | Adds `"native-structure"` v2 session-only identity; zero collision with ephemeral `native-parking-lot` |
| 21 | `electron/right-panel-layout-codec.d.cts` | `118a4de7` | `M` | `ACCEPT_VERBATIM` | Adds `readonly ["native-structure"]` to `PanelIdentity` union |
| 22 | `scripts/smoke-right-panel.mjs` | `118a4de7`, `feda548a` | `M` | `ACCEPT_VERBATIM` | Adds Session Structure UI smoke & removes `phase-chip` selectors; offline chat JSON fixture (`provider: "custom"`) is outside Purge Gate trees & valid under `AG_REQ_010` |
| 23 | `src/core/keyboard.ts` | `118a4de7` | `M` | `ACCEPT_VERBATIM` | Adds unbound `"open-session-structure"` action; verified compatible with `tests/keyboard-toggle-sidebar.test.ts` & `tests/render-settings.test.tsx` |
| 24 | `src/core/phases.ts` | `feda548a` | `M` | `ACCEPT_VERBATIM` | 1-line JSDoc update on `Phase3` |
| 25 | `tests/chat-dev-render.test.tsx` | `feda548a` | `M` | `ACCEPT_VERBATIM` | Verifies no phase label in teaching header (`initialAdhdMode` defaults to `false`) |
| 26 | `tests/keyboard-layout-rebind.test.tsx` | `118a4de7` | `M` | `ACCEPT_VERBATIM` | Parameterizes unbound action rebind test over `["toggle-agent-thinking", "open-session-structure"]` |
| 27 | `tests/plan-chip-toggle.test.tsx` | `feda548a` | `M` | `ACCEPT_VERBATIM` | Drops assertion on deleted `phase-chip` |
| 28 | `tests/render-phase-divider.test.tsx` | `feda548a` | `M` | `ACCEPT_VERBATIM` | Removes `PhaseChip` tests while retaining `PhaseDivider` & `teachStepIndex` tests |
| 29 | `tests/right-panel-layout.test.ts` | `118a4de7` | `M` | `ACCEPT_VERBATIM` | Adds `native-structure` layout persistence test |
| 30 | `tests/session-overview-model.test.ts` | `118a4de7` | `A` | `ACCEPT_VERBATIM` | Pure unit tests; zero retired-provider references |
| 31 | `tests/session-overview-navigation.test.tsx` | `118a4de7` | `A` | `ACCEPT_VERBATIM` | Linkedom tests for `resolveOverviewTarget` |
| 32 | `tests/session-overview-text.test.ts` | `118a4de7` | `A` | `ACCEPT_VERBATIM` | Markdown/math heading & preview parser tests |
| 33 | `tests/session-structure-panel.test.tsx` | `118a4de7` | `A` | `ACCEPT_VERBATIM` | React render/filter/plan-run tests for `SessionStructurePanel` / `SessionStructureTab` |

### 1.3 Non-Conflicting Semantic Intersection Matrix (Audited Against All 39 `REQ-*` + 8 ADRs)

| Seam | Upstream Surface | Existing Spec Invariant | Observed Finding | Resolution |
| :--- | :--- | :--- | :--- | :--- |
| `S-01` | `components/chat.tsx` `SessionStructureTab` portal + `Structure` chip + `open-session-structure` shortcut | `adhd-learnharness` `ADHD_REQ_013` (Screen-Off Synthesis Gate veil, `isTranscriptVeilActive`) | `<RightPanelRegion>` sits outside `data-page-main-body` / `transcriptColumnRef`, so an open Session Structure tab exposes headings, prose previews, and questions during `synthesisLocked === true` | **Human-locked `CL-01` (`REQ-003`):** disable chip/shortcut, suppress `onJump`, and render lock veil inside portal while `synthesisLocked === true` |
| `S-02` | `components/right-panel-{state,tabs}.ts`, `components/session-structure-panel.tsx`, `electron/right-panel-layout-codec.cjs` | `adhd-learnharness` `ADHD_REQ_015` & `ADR-004` (`native-parking-lot` in `components/right-panel.tsx:123`) | `native-parking-lot` uses ephemeral `state.add({ id: "native-parking-lot" })` while `native-structure` uses `attachRemembered` (`["native-structure"]`); `entry.focusContent?.()` is optional | Coexist cleanly with zero ID, tab-order, or layout-codec collision (`REQ-004`) |
| `S-03` | `components/session-navigation.tsx:82` `resolveOverviewTarget` (`.lh-source-passage > .lh-prose`) | `adhd-learnharness` `ADHD_REQ_017`, `ADHD_REQ_018` (`CuePresenter` in `components/chat.tsx:1956`) | Under `adhdMode === true`, `CuePresenter` wraps `.lh-prose`, so direct-child selector yields `null` and `resolveOverviewTarget` gracefully falls back to `row` | Non-breaking fallback; documented as verified behavior (`REQ-004`) |
| `S-04` | `components/phase-divider.tsx` (`PhaseChip` removal) & `components/chat.tsx` TopBar | `adhd-learnharness` `ADHD_REQ_012`, `ADHD_REQ_015`; `antigravity-first-class` `AG_REQ_011` | CodeGraph `callers(PhaseChip)` found only 2 callers (both updated by `feda548a`); zero ADHD or Antigravity code/tests depend on `PhaseChip`; `MissionClock` + `Park Tangent` sit cleanly beside `CoverageRing` and `PluginSessionTopBarActions` | Preserve merged TopBar composition (`REQ-002`) |
| `S-05` | `src/core/phases.ts` & `docs/plugin-api/phases.md` | `antigravity-first-class` `AG_REQ_015` (`tests/plugin-api-reference.test.ts`) | Both files updated identically in `feda548a`; all 13 runtime imports from `src/core/index.ts` verified present | Verify via `tests/plugin-api-reference.test.ts` (`REQ-011`) |
| `S-06` | `scripts/smoke-right-panel.mjs:96` (`provider: "custom", model: "synthetic"`) | `antigravity-first-class` `AG_REQ_010`, `AG_REQ_014` | Static offline saved-chat JSON fixture matching pre-existing lines `81`, `86`, `97` outside `src app components electron`; `AG_REQ_010` explicitly preserves deserializing historical `provider` strings | Accept verbatim; Purge Gate remains `0` matches (`REQ-007`) |
| `S-07` | `src/core/keyboard.ts`, `components/keyboard-shortcuts.tsx` | `adhd-learnharness` `ADHD_REQ_015` (`Alt+P` Parking Lot) | `"open-session-structure"` ships unbound (`binding: ""`); no collision with `Alt+P` or existing `KEYBOARD_ACTIONS` assertions | Accept verbatim (`REQ-004`) |
| `S-08` | `docs/architecture.md:91` | `adhd-learnharness` `T12` & `antigravity-first-class` `AG_REQ_015` | Auto-merged `**Session structure**` paragraph sits cleanly before Practice with zero contradiction against ADHD/Antigravity sections | Accept auto-merge & track additive sync docs in `doc-deltas.md` (`REQ-012`) |

---

## 2. Requirements (`REQ-001` – `REQ-012`)

### `REQ-001` (`P0`) — One-Way `--no-ff` Merge-Base Topology
- **When** executing the upstream sync from `origin/main` (`feda548aa3cbadb89b4176761473bfbdc5df3584`), **the system shall** operate inside an isolated worktree (`worktrees/exp-sync-main`, branch `sync/main-feda548a` created from `adhd-learning` @ `201a17e6`) and perform a true `--no-ff` 3-way merge (`git merge --no-ff origin/main`) so `git merge-base --is-ancestor feda548aa3cbadb89b4176761473bfbdc5df3584 HEAD` exits `0`.
- **The system shall** leave local `main` (`0f4252e2`) untouched as a clean upstream mirror and shall never merge `adhd-learning` into `main` or mutate the root checkout during execution.

### `REQ-002` (`P0`) — Deterministic `components/chat.tsx` Conflict & TopBar Resolution
- **When** resolving the textual conflict in `components/chat.tsx` (`L2436–L2449` of merged tree `b0c0d3bc`), **the system shall** retain upstream `scrollClassName="relative"` on `<ConversationContent>` AND retain `adhd-learning`'s `data-adhd-split-layout`, `data-synthesis-locked`, `aria-hidden={synthesisLocked || undefined}`, and blur/pointer-events veil classes on `transcriptColumnRef`.
- **In `components/chat.tsx` TopBar**, **the system shall** preserve upstream's `Structure` chip (`data-testid="session-structure-chip"` for `kind !== "practice"`) and removal of the teaching `<PhaseChip>`, alongside `adhd-learning`'s `{initialAdhdMode && (<><MissionClock ... /><button data-testid="park-tangent-toggle">Park Tangent</button></>)}`.

### `REQ-003` (`P0`) — Screen-Off Synthesis Gate Veil on `SessionStructureTab` (`CL-01`)
- **When** `initialAdhdMode === true` and `synthesisLocked === true` (`isTranscriptVeilActive(missionState, nowMs)`), **the system shall**:
  1. Disable the `Structure` top-bar button (`disabled={!surfaceTarget || synthesisLocked}`).
  2. Ignore the `open-session-structure` keyboard shortcut so it cannot open or focus the outline.
  3. Suppress `followStructure` (`onJump`) so outline jumps cannot scroll or flash the veiled transcript.
  4. When `structurePanel.root` is mounted, pass `visible={false}` / replace the rendered `<SessionStructureTab>` outline inside the portal with a screen-off lock notice (`data-testid="session-structure-synthesis-veil"`, `role="status"`) containing zero transcript headings, prose previews, learner messages, or questions.
- **When** `initialAdhdMode === false` OR `synthesisLocked === false`, **the system shall** preserve upstream `<SessionStructureTab>` rendering, shortcut, chip, and jump behavior verbatim.

### `REQ-004` (`P0`) — Non-Regression of All 31 `ACCEPT_VERBATIM` Paths & Right-Panel Coexistence
- **After** merging `origin/main`, **the system shall** preserve all 31 `ACCEPT_VERBATIM` upstream paths and the auto-merged `docs/architecture.md` paragraph intact, ensuring `native-structure` and `native-parking-lot` coexist in `RightPanelRegion` and `RightPanelTabs` without ID, keyboard (`ArrowDown`), or v2 layout-codec collisions.

### `REQ-005` (`P0`) — Zero-Dependency Executable Upstream Sync Guardrail Gate
- **The system shall** provide a zero-dependency Node ESM CLI (`scripts/verify-upstream-sync.mjs`) backed by a machine-readable JSON manifest (`scripts/upstream-sync-manifest.json`), runnable offline via `node scripts/verify-upstream-sync.mjs --base origin/main` with exit `0` on full pass and non-zero exit + structured violation report on any failed check.
- **The guardrail CLI shall** support `--base <git-ref>` (default `origin/main`), `--pre-sync <git-ref>` (optional pre-sync baseline for unfreeze provenance), `--root <path>` (default `process.cwd()`, enabling isolated temp-fixture testing), and `--json` for machine-readable output.

### `REQ-006` (`P0`) — 103-Path Retired-Provider Tombstone Resurrection Defense
- **The manifest (`scripts/upstream-sync-manifest.json`) shall** enumerate all 103 purged retired-provider paths deleted in `0f4252e2..201a17e6` (from `app/`, `components/`, `docs/`, `electron/`, `public/`, `scripts/`, `src/`, `tests/`), plus monotonic extension slots for any retired paths purged in future syncs.
- **When** `scripts/verify-upstream-sync.mjs` runs, **it shall** fail non-zero if ANY tombstoned path exists on disk OR in `git ls-tree -r --name-only HEAD`.

### `REQ-007` (`P0`) — Monotonic Zero-Residue Purge Gate Enforcement
- **When** `scripts/verify-upstream-sync.mjs` runs, **it shall** scan `src/`, `app/`, `components/`, and `electron/` for all banned retired-provider tokens declared in `scripts/upstream-sync-manifest.json` (minimum locked baseline: `claude-code`, `chatgpt`, `github-copilot`, `xai-subscription`, `custom-provider`, `CUSTOM_OPENAI_API_KEY`, `openrouter`, `openai-codex`, `bedrock-converse-stream`, `anthropic-messages`, `google-generative-ai`, `builtinProviders`, `OPENAI_API_KEY`, `GROQ_API_KEY`) and fail non-zero on any match.
- **Monotonicity lock:** Future syncs may only append newly introduced retired-provider tokens to the manifest; removing any baseline token shall fail the guardrail self-check.

### `REQ-008` (`P0`) — `eslint.config.mjs` 4-Zone Import Law & Upstream-Only Unfreeze Verifier
- **When** `scripts/verify-upstream-sync.mjs` runs, **it shall** structurally verify that `eslint.config.mjs` retains all 4 `import/no-restricted-paths` zones (`./components` -> `./core/index.ts` only; `./app` -> `./core/index.ts` & `./server/index.ts` only; `./src/core` forbids `agent`/`server`/`store`; `./src/agent` forbids `server`/`store`) with `"error"` severity.
- **When** `--pre-sync <ref>` is supplied (or auto-derived from `HEAD^1` on a merge commit), **the guardrail shall** inspect every changed file under the Upstream-Only Unfreeze paths (`package.json`, `package-lock.json`, `plugins/drawing-pad/**`, `plugins/coding-questions/**`, `eslint.config.mjs`) and fail non-zero if any changed blob differs from `<base>` OR if `package.json` introduces retired-provider dependencies/scripts.

### `REQ-009` (`P0`) — Protected Spec-Seam & Frozen-Asset Structural Integrity
- **When** `scripts/verify-upstream-sync.mjs` runs, **it shall** verify every critical non-conflicting spec seam remains wired in source:
  1. `src/server/adhd-pre-dispatch.ts` (`evaluateAdhdPreDispatchTexts`) invoked in `src/server/chat-handler.ts` and `src/server/jobs.ts`, and `AdhdPreDispatchError` + `prepareAndSteerChat` imported via `@/src/server` in `app/api/chats/[id]/steer/route.ts`.
  2. `supervisorGate.filterUpdateMessage` active in `src/server/pi/ui-stream.ts` (both `message_start` and `message_update`).
  3. `sameOriginRequestOrigin` enforced in `src/server/antigravity.ts` and `rejectAntigravityStream` wired in `src/agent/models.ts`.
  4. `applySeededModelSlots` applied ephemerally in `src/server/stores.ts` (`effectiveSettings`).
  5. `isTranscriptVeilActive`, `<SynthesisGate`, and `session-structure-synthesis-veil` present in `components/chat.tsx`.
  6. `AGENTS.md` preserves `<!-- BEGIN:nextjs-agent-rules -->`, `<!-- END:nextjs-agent-rules -->`, `# Session Start: Read HANDOFF.md First`, `# No guessing`, and ADHD Architecture summary; `tests/fixtures/golden-data/**` has zero diff against `201a17e6`.

### `REQ-010` (`P0`) — Mutation-Proven Guardrail Non-Vacuity & Negative Fixtures
- **The system shall** include an automated test suite (`tests/upstream-sync-guardrail.test.ts`) verifying every guardrail check against positive and negative temp-repo fixtures, AND downstream execution shall prove non-vacuity via **4 mandatory RED->GREEN Switch-Off / Hacker-Fixer mutation probes** (resurrected tombstoned file, injected retired token, weakened `eslint.config.mjs` zone, bypassed `adhd-pre-dispatch.ts` seam).

### `REQ-011` (`P0`) — Full Downstream Verification Oracle Parity
- **After** all sync and guardrail slices land in `worktrees/exp-sync-main`, **the system shall** pass all 7 post-execution Verification Oracle gates (`STRICT-VERDICTS.md §4`): merge-base ancestry, Zero-Residue Purge Gate, `verify-upstream-sync.mjs`, targeted ADHD (`T1`–`T11` + `p2-closure`) + Antigravity + Golden + Plugin API + Session Structure + Flashcards (`207/207`), `npm run lint && npm run typecheck && npm test`, `npm run build && node --check electron/*.cjs && node scripts/smoke-provider-runtime.mjs --standalone .next/standalone`, and empty `tests/fixtures/golden-data` diff.

### `REQ-012` (`P1`) — Diff Distillation, Evergreen Doc Sync, Hostile Audit & Worktree Hygiene
- **Before** any merge to `adhd-learning` or push (both requiring explicit human sign-off), **the execution workflow shall** apply diff distillation (zero TODOs, zero stray comments/dead code), sync queued doc deltas (`doc-deltas.md`), pass an independent read-only hostile audit (`0` Must-Fix / P0 / P1), and follow the CodeGraph worktree lifecycle (`codegraph init --local-only` on add; `codegraph uninit --force` before `git worktree remove`).

---

## 3. Data & CLI Contracts (`[VERIFIED]`)

```ts
// scripts/upstream-sync-manifest.json schema (zero-dependency static JSON)
export interface UpstreamSyncManifest {
	version: 1;
	baselinePreSyncRef: "201a17e6b170e6a92277119e9abb67a9894adee9";
	goldenFixturesRef: "201a17e6b170e6a92277119e9abb67a9894adee9";
	retiredPathTombstones: readonly string[];      // >= 103 exact repo-relative paths
	retiredTokenPatterns: readonly string[];       // >= 14 monotonic regex literals
	purgeScanRoots: readonly ["src", "app", "components", "electron"];
	upstreamUnfreezePaths: readonly string[];      // package*.json, eslint.config.mjs, frozen plugins
	protectedSeams: readonly { id: string; file: string; requiredPatterns: readonly string[] }[];
	frozenAgentsMarkers: readonly string[];
}
```

```ts
// scripts/verify-upstream-sync.mjs CLI & exit contract
// Usage: node scripts/verify-upstream-sync.mjs [--base <ref>] [--pre-sync <ref>] [--root <dir>] [--json]
export interface GuardrailCheckResult {
	id: "ancestry" | "tombstones" | "zero-residue" | "eslint-zones" | "unfreeze-provenance" | "protected-seams" | "agents-and-golden";
	ok: boolean;
	violations: readonly string[];
}
// Exit 0 iff every check.ok === true; Exit 1 on any violation; Exit 2 on invalid CLI args/manifest.
```

---

## 4. Non-Goals

- Installing any new npm dependency or modifying `package.json` / `package-lock.json` during this sync (`0f4252e2..feda548a` makes zero dependency changes).
- Modifying frozen `plugins/drawing-pad/**`, `plugins/coding-questions/**`, `eslint.config.mjs`, `tests/fixtures/golden-data/**`, `.env*`, `auth.json`, `*-credentials.json*`, `data/`, or `.fresh-data/`.
- Editing existing `specs/adhd-learnharness/**` or `specs/antigravity-first-class/**` during planning.
- Pushing to `origin`, mutating local `main`, or merging `sync/main-feda548a` into `adhd-learning` without explicit human sign-off.
- Rewriting unrelated pre-existing synthetic fixtures in `scripts/smoke-right-panel.mjs` (outside runtime trees and compatible with `AG_REQ_010`).

---

## 5. Clarifications Register (`[NEEDS CLARIFICATION]` = 0 Open)

| ID | Question | Resolution (Human-Locked) |
| :--- | :--- | :--- |
| `CL-01` | How should the upstream right-panel `SessionStructureTab` (`components/chat.tsx` portal into `<RightPanelRegion>`) behave during ADHD T8 Screen-Off Synthesis Lock (`ADHD_REQ_013`, `synthesisLocked === true`)? | **Veil & disable during synthesis lock:** disable `Structure` chip & `open-session-structure` shortcut, suppress `onJump`, and replace the portal outline with a screen-off lock notice while `synthesisLocked === true` (zero behavior change when unlocked or `adhdMode === false`) (`REQ-003`, `ADR-002`) |
