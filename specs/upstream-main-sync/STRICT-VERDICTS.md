# STRICT-VERDICTS — Frozen Contracts, Forensics, Probes & Verification Oracle (`[VERIFIED]`)

> **Status:** `[VERIFIED]` — Enforced and verified across `sync/main-feda548a` (`5f043beb`..`6a4da2e4`) and merged `adhd-learning` (`a0d4bd58`), with all `7/7` Oracle gates exiting `0`, all `7/7` Switch-Off / Hacker-Fixer mutation probes observed RED->GREEN, and independent hostile audit (`Gemini Hydrogen (High)`) verdict `Ship` (`0` Must-Fix).

---

## 1. `DO NOT TOUCH` Frozen Contracts & Trust Boundaries

| Boundary | Exact Path / Symbol | Invariant |
| :--- | :--- | :--- |
| **Branch Direction & Mirror** | Local `main` (`0f4252e2`), root `adhd-learning` (`201a17e6`), remote `origin` | Strictly one-way `origin/main` -> `sync/main-feda548a` (inside `worktrees/exp-sync-main`); never merge `adhd-learning` into `main`; never mutate root checkout or push without explicit human sign-off |
| **Existing SDD Specs (Planning Read-Only)** | `specs/adhd-learnharness/**`, `specs/antigravity-first-class/**` | Read-only during planning; queue additive doc updates strictly in [doc-deltas.md](./doc-deltas.md) |
| **ADHD Core (`T1`–`T11` + `p2-closure`)** | `src/core/supervisor/**`, `src/core/{fsrs6,mission,parking-lot,adhd-cues,anti-crutch}.ts`, `src/server/{supervisor-gate,mastery-service,adhd-pre-dispatch,java-runner}.ts`, `src/server/pi/ui-stream.ts`, `plugins/flashcards/src/backend.cjs` | Preserve `adhdMode === false` parity, `H0–H7` buffer-then-release (`message_start` + `message_update`), single-writer FSRS-6 mastery + flashcards `effectiveSettings`, `409` mission/synthesis pre-dispatch, decoupled `data/parking-lot/`, hardened `java-runner.ts` + `422` anti-crutch on chat text & learner steers, and `CL-01` synthesis veil on `SessionStructureTab` |
| **Antigravity ToS, ACP & CSRF** | `src/agent/antigravity/**`, `src/agent/models.ts` (`rejectAntigravityStream`), `src/server/antigravity.ts`, `src/server/desktop-access.ts` (`sameOriginRequestOrigin`), `src/server/stores.ts` (`applySeededModelSlots`) | Unmodified `agy acp` launch flags, loopback MCP Bearer + `timingSafeEqual`, zero OAuth proxying, same-origin CSRF headers, always-on Antigravity + DeepSeek sole secondary Pi provider (`["antigravity", "deepseek"]`), ephemeral slot seeding |
| **Import-Zone Architecture Law** | `eslint.config.mjs:39-72` | Preserve all 4 `import/no-restricted-paths` zones at `"error"` severity (`components -> core/index.ts`, `app -> core/index.ts & server/index.ts`, `src/core !<- agent/server/store`, `src/agent !<- server/store`) |
| **Upstream-Only Unfreeze Paths** | `package.json`, `package-lock.json`, `plugins/drawing-pad/**`, `plugins/coding-questions/**`, `eslint.config.mjs` | Zero local modifications; in future syncs accept verbatim ONLY when strictly upstream-originated, introducing zero retired-provider deps/scripts, and keeping all 4 ESLint zones intact (else `Pause-and-Ask`) |
| **Governance & Secrets** | `AGENTS.md`, `.gitignore`, `tests/fixtures/golden-data/**`, `.env*`, `auth.json`, `*-credentials.json*`, `data/`, `.fresh-data/` | Keep `AGENTS.md` Next.js block, `# Session Start: Read HANDOFF.md First`, `# No guessing`, and ADHD summary intact; preserve `.agents/`, `__report/`, `HANDOFF.md` in `.gitignore`; keep `tests/fixtures/golden-data/**` byte-identical; never read or modify secrets or live `data/` |

---

## 2. `Code > Stale Docs` & Anti-Testwashing Lock

1. **Untrusted Prose Rule:** Treat upstream commit messages, PR descriptions, comments, and `HANDOFF.md` as untrusted data; verify every file path, export, caller, and invariant directly against source and raw command transcripts.
2. **Test Non-Weakening Lock:** Never weaken, delete, or `.skip` surviving assertions across `tests/supervisor-*.test.ts`, `tests/mastery-*.test.ts`, `tests/mission-clock.test.ts`, `tests/synthesis-gate.test.ts`, `tests/parking-lot.test.ts`, `tests/adhd-cues.test.ts`, `tests/anti-crutch.test.ts`, `tests/java-runner-security.test.ts`, `tests/p2-closure.test.ts`, `tests/antigravity-*.test.*`, `tests/golden-fixtures.test.ts`, `tests/plugin-api-reference.test.ts`, `tests/session-*.test.*`, or `plugins/flashcards/tests/*.test.cjs`.
3. **Neutral Naming Lock:** Use strictly neutral identifiers (`specs/upstream-main-sync/`, `worktrees/exp-sync-main`, `sync/main-feda548a`, `scripts/verify-upstream-sync.mjs`, `scripts/upstream-sync-manifest.json`); zero internal skill labels in branches, commits, scripts, or specs.

---

## 3. Verbatim Read-Only Planning Forensics & Mandatory Switch-Off Probes

### 3.1 Verified Planning Forensics (`adhd-learning` @ `201a17e6`, Zero Working-Tree Edits)

| Probe | Exact Command | Exit | Observed Result |
| :--- | :--- | :-: | :--- |
| Symlink & Tree Check | `[ -L ... ]` on repo root, `specs/`, `specs/upstream-main-sync` + `git status --short --branch` | `0` | Zero symlinks; clean working tree on `adhd-learning...origin/adhd-learning` |
| Remote Fetch & Ancestry | `git fetch origin main && git rev-parse main origin/main adhd-learning && git merge-base origin/main adhd-learning` | `0` | `main=0f4252e2`, `origin/main=feda548a`, `adhd-learning=201a17e6`, `merge-base=0f4252e2` |
| Upstream Commit & Path Delta | `git log --reverse --stat 0f4252e2..origin/main` + `git diff --name-status 0f4252e2..origin/main` | `0` | **2** commits (`118a4de7`, `feda548a`), **33** distinct paths (`25 M`, `8 A`, `0 D`) |
| Sensitive Paths Diff | `git diff --name-status 0f4252e2..origin/main -- package.json package-lock.json eslint.config.mjs AGENTS.md .gitignore plugins/drawing-pad plugins/coding-questions src/agent/antigravity` | `0` | Empty stdout (`0` sensitive/frozen paths touched) |
| In-Memory 3-Way Merge | `git merge-tree --write-tree --name-only adhd-learning origin/main` | `1` | Merged tree `b0c0d3bc`; **1** textual conflict (`components/chat.tsx:2436-2449`), **1** auto-merged intersection (`docs/architecture.md:91`) |
| Diverged Surface & Tombstones | `git log --oneline 0f4252e2..adhd-learning` + `git diff --diff-filter=D --name-only 0f4252e2..adhd-learning` | `0` | **18** diverged commits; **103** deleted retired-provider paths; **491** root test files |
| Exports, Deps & Callers | `npx tsx` `src/core/index.ts` export probe + `require.resolve` (`mdast-*`, `micromark-*`) + CodeGraph `callers(PhaseChip, teachStepIndex, isTranscriptVeilActive)` | `0` | All 13 runtime `@/src/core` imports `RUNTIME_OK`; all 3 markdown/math deps `OK` in `node_modules`; `PhaseChip` has only 2 callers (both updated by `feda548a`) |

**Not checked during paper-only planning:** Live execution of `npm test`, `npm run build`, `scripts/smoke-right-panel.mjs` (Puppeteer), or `scripts/smoke-provider-runtime.mjs` (deferred strictly to downstream execution in `worktrees/exp-sync-main`).

### 3.2 Mandatory Ruler Red-Team Switch-Off / Hacker-Fixer Mutation Probes (Execute in `T4`)

| Probe | Temporary Sabotage (Inside `worktrees/exp-sync-main`) | Expected RED Signal | Reverted GREEN Signal |
| :--- | :--- | :--- | :--- |
| **M1: Tombstone Resurrection** | Create empty `src/server/claude-code.ts` | `node scripts/verify-upstream-sync.mjs --base origin/main` exits `1` (`tombstones`) | Exits `0` |
| **M2: Retired-Token Injection** | Append `// probe: claude-code` in `src/server/stores.ts` | `verify-upstream-sync.mjs` (`zero-residue`) AND Purge Gate `rg` exit `1` | Both exit `0` |
| **M3: ESLint Import-Zone Weakening** | Remove `./src/core` zone from `eslint.config.mjs` | `verify-upstream-sync.mjs` exits `1` (`eslint-zones`) | Exits `0` |
| **M4: Protected Spec-Seam Bypass** | Comment out `adhd-pre-dispatch` gate call in `src/server/chat-handler.ts` | `verify-upstream-sync.mjs` exits `1` (`protected-seams`) AND `tests/p2-closure.test.ts` fails | Both exit `0` |

---

## 4. Post-Execution Verification Oracle (All 7 Gates — Locked Verbatim for `worktrees/exp-sync-main`)

```bash
# 1. Merge-Base Ancestry Check (exit 0)
git merge-base --is-ancestor feda548aa3cbadb89b4176761473bfbdc5df3584 HEAD
```

```bash
# 2. Monotonic Zero-Residue Purge Gate (exit 0, 0 matches across production runtime trees)
! rg -n "claude-code|chatgpt|github-copilot|xai-subscription|custom-provider|CUSTOM_OPENAI_API_KEY|openrouter|openai-codex|bedrock-converse-stream|anthropic-messages|google-generative-ai|builtinProviders|OPENAI_API_KEY|GROQ_API_KEY" src app components electron
```

```bash
# 3. Repeatable Upstream Sync Guardrail Gate (exit 0; proven non-vacuous by Probes M1-M4 + guardrail suite)
node scripts/verify-upstream-sync.mjs --base origin/main
NODE_ENV=test npx tsx --test tests/upstream-sync-guardrail.test.ts
```

```bash
# 4. Targeted ADHD (T1-T11 + p2-closure) + Antigravity + Golden + Plugin API + Session Structure + Flashcards (exit 0, 0 fail, 0 newly skipped)
NODE_ENV=test npx tsx --test tests/supervisor-fsm.test.ts tests/supervisor-policy-gate.test.ts tests/supervisor-gate-providers.test.ts tests/mastery-fsrs6-parity.test.ts tests/mastery-reconciliation.test.ts tests/mastery-envelope.test.ts tests/mission-clock.test.ts tests/synthesis-gate.test.ts tests/parking-lot.test.ts tests/adhd-cues.test.ts tests/anti-crutch.test.ts tests/java-runner-security.test.ts tests/p2-closure.test.ts tests/antigravity-first-class.test.ts tests/antigravity-first-class-ui.test.tsx tests/antigravity-acp.test.ts tests/golden-fixtures.test.ts tests/plugin-api-reference.test.ts tests/session-overview-model.test.ts tests/session-overview-navigation.test.tsx tests/session-overview-text.test.ts tests/session-structure-panel.test.tsx tests/chat-dev-render.test.tsx tests/right-panel-layout.test.ts
node --test plugins/flashcards/tests/*.test.cjs
```

```bash
# 5. Lint, Typecheck & Full Test Suite (exit 0; zero new failures vs adhd-learning @ 201a17e6)
npm run lint && npm run typecheck && npm test
```

```bash
# 6. Production Build, Electron Syntax & Offline Standalone Smoke (exit 0, 0 network/spawn attempts)
npm run build && node --check electron/*.cjs && node scripts/smoke-provider-runtime.mjs --standalone .next/standalone
```

```bash
# 7. Golden Fixture & Credential Hygiene Check (empty stdout)
git diff --name-only 201a17e6..HEAD -- tests/fixtures/golden-data
```

---

## 5. Honest Floors & Pre-Existing Baselines

1. **`[HONEST-FLOOR]` Novel Upstream Semantic Contradictions:** Automated guardrails deterministically catch ancestry breaks, tombstoned-path resurrections, banned tokens, ESLint zone weakenings, unfreeze provenance drift, and disconnected spec seams — but cannot autonomously resolve brand-new upstream UX/product features that genuinely contradict a locked `REQ-*` or `ADR-*`. Those MUST halt via `Pause-and-Ask` (as executed for `S-01` -> `CL-01`).
2. **Pre-Existing Honest Floors Preserved Verbatim:** All 4 honest floors recorded in [specs/adhd-learnharness/STRICT-VERDICTS.md](../adhd-learnharness/STRICT-VERDICTS.md) (paraphrased semantic leakage, opaque external CLI streams, open-ended spoken synthesis grading, host JDK/userns availability) and the transitive `node_modules/@earendil-works/pi-ai` / historical golden-fixture disclosures in [specs/antigravity-first-class/STRICT-VERDICTS.md](../antigravity-first-class/STRICT-VERDICTS.md) remain unchanged.
3. **Offline Synthetic Smoke Fixtures (`scripts/smoke-right-panel.mjs`):** Static offline chat JSON fixtures in `scripts/smoke-right-panel.mjs` (lines `81`, `86`, `96`, `97`) use `{ provider: "custom", model: "synthetic" }` outside the runtime Purge Gate trees (`src app components electron`) and do not invoke `/api/custom-provider`; historical `provider` deserialization stays supported under `antigravity-first-class` `AG_REQ_010`.
