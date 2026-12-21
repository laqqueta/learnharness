# STRICT-VERDICTS — Constitution, Forensic Audit & Honest Floors

> **Status:** `[VERIFIED]` — Post-merge root verification & independent hostile audit recorded on `adhd-learning`.
> **Audit Date:** `2026-12-21` | **Branch:** `adhd-learning` | **Baseline:** `0f4252e2` | **Feature:** `3bdf3e1c` | **Merge:** `565888d5` | **P1-Fix HEAD:** `fc0cdcb9`

---

## 1. Constitution & Falsifiable Invariants

### 1.1 Pinned Stack & Host Runtime (Verified on Disk)
- **App:** `learnharness@0.9.3` (`package.json:2-3`, AGPL-3.0-only, ESM)
- **Framework / Runtime:** Next.js `^16.4.6`, React `^19.2.8`, Electron `^44.9.3`, TypeScript `^5.6.0`, `@earendil-works/pi-agent-core@1.10.0`, `@earendil-works/pi-ai@1.10.0`, `sherpa-onnx-node@2.0.1`, `zod@^4.4.3`, `typebox@^1.3.27`
- **Java Toolchain (Host Verified):** OpenJDK `25.0.2` (`/home/jee/.sdkman/candidates/java/current/bin/{javac,javap,java}`)
- **Linux Isolation Primitives (Host Verified):** `/usr/bin/bwrap` (present), `/usr/bin/unshare` (present), `docker` (`MISSING`)

### 1.2 Pure-Core / Imperative-Shell Boundaries ([eslint.config.mjs:39-72](../../eslint.config.mjs#L39-L72))

| Layer | Allowed Imports | Forbidden Imports |
| :--- | :--- | :--- |
| `src/core/**` | Pure stdlib/types only (zero I/O, FS, network, clock, DB) | `src/agent/**`, `src/server/**`, `src/store/**` |
| `src/agent/**` | `src/core/**` + injected ports/closures | `src/server/**`, `src/store/**` |
| `src/store/**` | `node:fs`, `src/store/atomic-write.ts`, `src/core/**` | Browser/React/Next UI modules |
| `src/server/**` | `src/core/**`, `src/agent/**`, `src/store/**` | Browser/React components |
| `app/**` | `@/src/core`, `@/src/server` barrels ONLY | Direct internal `src/*/*` deep imports |
| `components/**` | `@/src/core` barrel ONLY | `@/src/server`, `src/agent/**`, `src/store/**` |

### 1.3 `DO NOT TOUCH` Zones & Anti-Shortcut Locks
1. **Frozen Files & Blocks:**
   - Never delete or alter `<!-- BEGIN:nextjs-agent-rules --> ... <!-- END:nextjs-agent-rules -->` or `# No guessing` in `AGENTS.md`.
   - Never read or touch `.env`, `.env.*`, `auth.json`, `chatgpt-credentials.json*`, `github-copilot-credentials.json*`, `xai-credentials.json*`, `data/`, or `.fresh-data/`.
   - Never modify unrelated `plugins/drawing-pad/` to silence baseline `BF-07`.
   - Never weaken or delete existing regression tests (`tests/*.test.*`, `plugins/flashcards/tests/scheduler.test.cjs`, `plugins/coding-questions/tests/runner.test.ts`).
2. **`Code > Stale Docs`:** Live working contracts in `src/` and `plugins/` take precedence over stale prose; root doc updates remain queued in [doc-deltas.md](./doc-deltas.md) until post-verification.
3. **No Mixed Refactors:** Safety/security fixes, structural extractions (`T4`), behavioral features, and metadata updates (`T12`) execute in separate atomic slices.
4. **Banned AI-Slop:** No prompt-only enforcement of deterministic invariants, no pass-through wrappers, no silent catches masking store corruption, no tautological mocks replacing real subprocess/FSRS-6 execution.

---

## 2. Verbatim Read-Only Baseline Oracle Results

Captured during Phase 1 with zero edits to app, plugin, or test files:

| Check | Exact Command | Exit Code | Observed Result (Verbatim) |
| :--- | :--- | :--- | :--- |
| Typecheck | `npm run typecheck` | **`2` (FAIL — pre-existing)** | 4 TS errors in `plugins/drawing-pad/src/main.ts` (`57,17`, `270,119`, `273,31`) and `plugins/drawing-pad/tests/frontend.test.ts` (`174,31`) (`PluginPageWindowRegistration.close`, `PluginRegisteredPageWindow.background`). |
| Lint | `npm run lint` | **`0` (PASS)** | `eslint .` passed (`89s`, zero errors). |
| Core Test Suite | `npm test` (`NODE_ENV=test tsx --test tests/*.test.ts tests/*.test.tsx`) | **`1` (FAIL — 2 pre-existing/env failures)** | `tests 6933` \| `suites 755` \| `pass 6927` \| `fail 2` \| `skipped 4` \| `cancelled 0` \| `todo 0` (`296,342 ms`). Failures: `tests/chatgpt-dev-ipc.test.ts:67` and `tests/jobs.test.ts:286`. |
| Flashcards FSRS-6 | `node --test plugins/flashcards/tests/scheduler.test.cjs` | **`0` (PASS)** | `tests 18` \| `pass 18` \| `fail 0` \| `skipped 0` (`167.56 ms`). |
| Git & JDK Probe | `env -u GIT_DIR ... git rev-parse ...` + `javac`/`javap`/`java -version` | **`0` (PASS)** | Git repo `true`, branch `adhd-learning`; `javac 25.0.2`, `javap 25.0.2`, `openjdk version "25.0.2" 2026-01-20`. |
| Sandbox Probe | `command -v bwrap unshare docker` | **`0` (PASS)** | `bwrap: /usr/bin/bwrap`, `unshare: /usr/bin/unshare`, `docker: MISSING`. |

### 2.1 Verbatim Post-Merge Root Oracle Results (`adhd-learning`, post-`fc0cdcb9` + P2 #7 + worktree cleanup)

Executed directly inside `/home/jee/Projects/learnharness` after merging `delulu/adhd-t1-t11` (`3bdf3e1c` -> `565888d5`), fixing the 4 P1 regressions (`fc0cdcb9`), resolving P2 #7 (`plugins/flashcards/src/backend.cjs`), and removing the merged rollback worktree:

| Check | Exact Command | Exit Code | Observed Result (Verbatim) |
| :--- | :--- | :--- | :--- |
| Cleanliness & Frozen Files | `git diff --name-only 0f4252e2..HEAD -- plugins/drawing-pad plugins/coding-questions package.json package-lock.json` | **`0` (PASS)** | Empty stdout (`0` frozen/unintended files modified; `.agents/`, `__report/`, `HANDOFF.md` gitignored). |
| `T1`–`T11` + P1 + P2 #7 Suites (19 files) | `NODE_ENV=test npx tsx --test tests/supervisor-fsm.test.ts ... tests/plugin-api-reference.test.ts` | **`0` (PASS)** | `tests 128` \| `pass 128` \| `fail 0` (`16.1s`; includes P2 #7 `dayStartHour`/`desiredRetention` parity test in `tests/mastery-reconciliation.test.ts:467-604`). |
| All Flashcards Plugin Tests | `node --test plugins/flashcards/tests/*.test.cjs` | **`0` (PASS)** | `tests 207` \| `pass 207` \| `fail 0` (`4.8s`). |
| Raw Root ESLint & Import Law | `npm run lint` (`eslint .`) | **`0` (PASS)** | **`0` errors, `0` warnings** directly on raw `npm run lint` after removing merged `worktrees/delulu-adhd-t1-t11`. |
| Root Typecheck | `npm run typecheck` (`tsc --noEmit`) | **`2` (Baseline only)** | **`0` TS errors** across root `app/`, `components/`, `src/`, `tests/`, `plugins/flashcards/`, `plugins/coding-questions/`. Only the 4 pre-existing `plugins/drawing-pad/` errors (`main.ts:57,270,273`, `frontend.test.ts:174`). |
| Full Root Test Suite (Baseline Delta on `fc0cdcb9`) | `npm test` (`NODE_ENV=test tsx --test tests/*.test.ts tests/*.test.tsx`) | **`1` (Exact baseline parity — `0` new failures)** | `tests 6991` \| `suites 767` \| `pass 6985` \| `fail 2` \| `skipped 4` (`284,735 ms`). Delta vs `0f4252e2`: **`+58` new passing tests (`+12` suites), `0` new failures**; only pre-existing `tests/chatgpt-dev-ipc.test.ts:67` and `tests/jobs.test.ts:286` fail. |
| Independent Hostile Audit | `Gemini Helium (High)` read-only `research` subagent (conv `7cd4abfb-462d-4a6b-bec3-d275fae3e6d0`) | **`PASS`** | Initial merge `565888d5` failed on 4 P1 root-test regressions (`status-tokens`, `settings`, `plugin-learning`, `plugin-api-reference`). All 4 P1s fixed in `fc0cdcb9` with zero test edits; re-audit verdict **`PASS`** (`0 P0, 0 P1, 5 [DEFERRED-P2]` after P2 #7 fix). Same-family distinct-model audit disclosure noted. |

### 2.2 Deferred Minor P2 Follow-Ups (`0` Remaining — All 6 P2 Items `[VERIFIED]`)

- `[VERIFIED]` **Resolved — Flashcards `dayStartHour`/`retention` consistency (former P2 #7)** (`plugins/flashcards/src/backend.cjs:108-116,147-170,520-602`, `tests/mastery-reconciliation.test.ts:467-604`): `effectiveSettings(s)` now unifies `counts()`, `view()` (`settings`, `decks.due`, `statistics`), `validTicket()`, `next-review`, `reveal-review`, and `rate-review` against `mastery.getSettings()` while remaining 100% backward-compatible when `ctx.learning.mastery` is absent. *(Note: Flashcards UI `save-settings` at `backend.cjs:262` / `main.js:366-375` writes only to local `flashcards.json`, so editing `retention`/`dayStart` in plugin Settings while core mastery is active silently reverts on `view()` until plugin Settings disables those fields or bridges writes.)*

1. `[VERIFIED]` **Resolved — Plugin learning JSDoc & `docs/plugin-api/` parity** (`src/server/plugin-learning.ts:18-23`, `src/core/plugins.ts:95-116`, `src/server/plugins.ts:49-50`, `docs/plugin-api/plugins.md:1628-1631,1716-1717`, `tests/p2-closure.test.ts:74-109`): JSDoc and regenerated `docs/plugin-api/plugins.md` accurately document read-only core session/graph access plus the optional writable single-writer `mastery` bridge injected for trusted local plugins; `tests/plugin-learning.test.ts` and `tests/plugin-api-reference.test.ts` remain unmodified and green.
2. `[VERIFIED]` **Resolved — Java harness lexical collision scanner** (`src/core/anti-crutch.ts:68-365`, `tests/p2-closure.test.ts:111-249`): Replaced single-match regex `extractHarnessClassName` with JLS §3.3 Unicode escape pre-decoding (`decodeJavaUnicodeEscapes`) + lexical tokenizer stripping `//`, `/*...*/`, `'...'`, `"..."`, and Java text blocks (`"""..."""` with backslash escapes) + `extractJavaTypeDeclarations` validating all `class`, `interface`, `enum`, `record`, and `@interface` declarations against `JAVA_CLASS_NAME_RE` and rejecting any collision with `req.className` (`400` pre-spawn).
3. `[VERIFIED]` **Resolved — Java runner hardening** (`src/server/java-runner.ts:217-313,549-558,596-612`, `src/server/index.ts:118-131`, `tests/p2-closure.test.ts:251-354`): Removed the `250ms` Step-2 timeout floor (`remainingTimeoutMs <= 0` returns immediate `status: "timeout"` without spawning Step 2), added `"-proc:none"` to `javac`, and memoized `detectLinuxIsolation` in `globalThis` strictly for default host probes (`bwrapBin === undefined && unshareBin === undefined && probeEnv === undefined`) while bypassing cache for custom options/`probeEnv`.
4. `[VERIFIED]` **Resolved — Steer pre-dispatch gates** (`src/server/adhd-pre-dispatch.ts:1-144`, `app/api/chats/[id]/steer/route.ts:14-41`, `src/server/jobs.ts:333-373`, `src/server/chat-handler.ts:334-356`, `tests/p2-closure.test.ts:356-625`): Enforces `409 synthesis_locked` and `422 anti_crutch_hypothesis_required` under `adhdMode === true` on `POST /api/chats/[id]/steer`, `prepareAndSteerChat`, and learner `role === "user"` entries in `handleChatInput` `input.type === "steers"` (including back-to-back mid-turn queued steers), while explicitly exempting server-originated job/probe-handoff wake steers (`deliverJobResult`) and preserving `adhdMode === false` default behavior.
5. `[VERIFIED]` **Resolved — Policy gate `message_start` defense-in-depth** (`src/server/pi/ui-stream.ts:192-206,315-344`, `tests/p2-closure.test.ts:627-863`): Filters `uniqued.type === "message_start"` symmetrically through `supervisorGate.filterUpdateMessage` when `gateActive && supervisorGate`, forwarding only visible non-prose blocks and emitting a single deferred filtered `message_start` before subsequent visible `message_update` frames so downstream slot trackers avoid duplicate cards.

- **Independent Audit (`delulu/p2-closure`):** Read-only `Gemini Hydrogen (High)` hostile auditor (`8d3e9264-c4e0-4824-b68b-01210144e8ec`; same-family distinct-model bias disclosed) scored **`PASS`** across all 5 rubric dimensions with **0 P0, 0 P1, 0 P2** findings after closing 2 initial P2 edge-case notes (deferred `message_start` slot framing + JLS §3.3 `\uXXXX` pre-lexing).

---

## 3. Pass / Fail Audit Verdicts

### 3.1 Report Citation & Metric Verification (`__report/2026-Q4-agentic-learning.md`)

| Claim Under Audit | Verdict | Grounded Observation |
| :--- | :--- | :--- |
| Report file length = 393 lines | **FAIL (Minor)** | Actual file is **392 lines** (`L1–L392`). |
| `Cai & Mizuno (2026)` (explicit cues, delay discounting, blunted error salience, IIRV, state rigidity) | **PASS (External Report — User-Kept)** | Originates from a separate user report retained verbatim as `EX-01` in `SPEC.md §1.2` (outside `__report/2026-Q4-agentic-learning.md` and `image1.png`–`image6.png`, where delay discounting is separately covered by **Jackson & MacKillop (2016)**, `d = 0.43`, `N = 3,913`, ref 12, `L95`). External PDF/URL not independently verified on disk. |
| `Levy & Stukalin (2024)` (`d = 0.54` self-efficacy mediation) | **PASS (External Report — User-Kept)** | Originates from a separate user report retained verbatim as `EX-02` in `SPEC.md §1.2` (outside `__report/2026-Q4-agentic-learning.md` and `image1.png`–`image6.png`); grounds the `d = 0.54` self-efficacy mediation chain and 2-part Earned-Proof Checkpoint contract (`provenCapability` + `realCodePayoff`, `noFakePraise`). External PDF/URL not independently verified on disk. |
| Prompt-only leakage `~33%` attributed to `arXiv:2608.12292` | **FAIL (Misattribution)** | **`33.3%` (8/24; 6/8 on Turn 1)** is **Skillpack (Stan Girard, Nov 2026, ref 57, `L79`, `image3.png`)**. **`arXiv:2608.12292`** (Aug 2026, ref 18, `L83`) is the **Supervisor Architecture** (non-LLM Policy Core `H0–H7`, deterministic detectors, single writer, Principle 4). |
| Tetzlaff et al. (2025) Expertise Reversal Effect | **PASS** | Verified verbatim (`L77`, refs 68, 112–115): novice scaffolding `d = 0.505`, higher-prior-knowledge `d = -0.428`, asymmetric toward novices. |
| Stern & Halamish / Lyu et al. whole-concept vs micro-chunk recall after 2 days | **FAIL (Conflation)** | 2-day whole-text vs section recall is **Stern & Halamish (2023, `PMC10715433`, ref 13, `L105`)**; **Lyu, Chung & Zhang (Dec 2026, `arXiv:2612.22620`, ref 25, `L67`, `image4.png`)** is immediate unaided post-test reversal (`-13.0` to `-16.5 pp`). |
| FSRS-6 `95%+` burnout cliff (`2.17x–2.37x`) & `85%–88%` zone (`0.55x–0.81x`) | **PASS (with broken Ref 188 flagged)** | Verified verbatim (`L183`, `image1.png`, `image5.png`: `2.37x` at `95%`, `4.22x` at `97%`, `0.55x–0.77x` at `85%–88%` for FSRS-6 `w20=0.2`). **Ref 188 (`L388`)** is broken (`unknown_url`), though the equation in `image5.png` is algebraically verifiable. |
| Tazike et al. visual separation + `~125w` ceiling | **FAIL (Conflation)** | **Tazike, Taheri & Cafaro (ref 165, `L130`, `L159`)** is split layout; **`125w/turn`** is **Skillpack (ref 57, `L79`, `image3.png`)** + Han et al. readability (`L130`, ref 163). |
| Tariq (2026) Tangent Parking Lot | **PASS** | Verified verbatim (`L108, L130, L162`, ref 154, July 2026 Tampere thesis, N = 8). |
| Shen & Tamkin / Yasir et al. (`24%` Iterative AI Debugging vs `65%` Conceptual Inquiry vs `86%` solo-first + explain) | **FAIL (Conflation + Label Drift)** | `24%` / `65%` / `86%` (**`Generation-Then-Comprehension`**, not "solo-first + explain", small exploratory `n = 2–7`) are strictly **Shen & Tamkin (2026, ref 4, `L65`, `image4.png`)**. **Yasir et al. (BEA 2026, `arXiv:2605.16207`, ref 124, `L85`)** analyzed 10,836 proof-step pairs (gatekeeping/coddling). |
| Baseline ergonomics (`[TRAP CHECK]`, `<=10`-line deceptive opener, exact broken-token pinpoint, jargon gloss, etc.) | **PASS (Re-Attributed)** | Valid user-supplied smoke-tested requirements (`SPEC.md §1.3`), explicitly separated from `__report` citations. |

### 3.2 Codebase & Architectural Risk Verdicts

| Audit Item | Verdict | Observed Evidence (`path:line`) |
| :--- | :--- | :--- |
| Knowledge Graph is exposure-only; Practice write-back blocked | **PASS (Confirmed Gap)** | [src/core/contracts/graph.ts:8-10](../../src/core/contracts/graph.ts#L8-L10), [src/server/chat-handler.ts:1032-1041](../../src/server/chat-handler.ts#L1032-L1041) (`record.kind !== "practice"`). |
| Flashcards already implements FSRS-6 | **PASS (Confirmed Native)** | [plugins/flashcards/src/scheduler.cjs:3-217](../../plugins/flashcards/src/scheduler.cjs#L3-L217) (`ts-fsrs 5.2.3` + `5.3.1`, 18/18 tests passing); lacks `0.85–0.88` default and daily review cap ([store.cjs:51](../../plugins/flashcards/src/store.cjs#L51), [backend.cjs:496-540](../../plugins/flashcards/src/backend.cjs#L496-L540)). |
| Hint ladder currently lives only in prompt prose and bans reveals | **PASS (Confirmed Defect `BF-02`)** | [src/agent/tools/practice.ts:12-13](../../src/agent/tools/practice.ts#L12-L13), [src/agent/prompts/practice/10-doctrine.md:87,112](../../src/agent/prompts/practice/10-doctrine.md#L87). |
| Plugin API v1 cannot enforce Module 1 stream gating or Module 2 single-writer mastery | **PASS (Hard Blocker Confirmed)** | [src/server/plugin-host.ts:385-445](../../src/server/plugin-host.ts#L385-L445) (additive instructions/tools/questions/problems + read-only `ctx.learning` only). |
| Antigravity ACP bypasses `streamFn` | **PASS (Confirmed Risk)** | [src/agent/app-agent.ts:9-13](../../src/agent/app-agent.ts#L9-L13), [src/agent/antigravity/acp-agent.ts:911-940](../../src/agent/antigravity/acp-agent.ts#L911-L940) -> mitigated by gating at `src/server/pi/ui-stream.ts` (`ADR-002`). |
| Existing `side-chats` auto-inject into main teacher context | **PASS (Confirmed Conflict `BF-05`)** | [src/server/side-chat.ts:1-4](../../src/server/side-chat.ts#L1-L4), [src/server/chat-handler.ts:843-853](../../src/server/chat-handler.ts#L843-L853) -> mitigated by dedicated decoupled `data/parking-lot/` (`ADR-004`). |
| Existing `coding-questions` runner leaks `process.env` & runs arbitrary `tests.program` | **PASS (Confirmed P0 Security Defect `BF-01`)** | [plugins/coding-questions/src/runner.ts:68-76,174](../../plugins/coding-questions/src/runner.ts#L68-L76) -> mitigated by allowlisted/scrubbed `src/server/java-runner.ts` (`ADR-003`). |

---

## 4. Mandatory `[HONEST-FLOOR]` Disclosures

These 4 requirements have real technical ceilings that **cannot** be bluffed as 100% deterministic in pure code:

1. **`[HONEST-FLOOR]` Subtle Paraphrased Semantic Answer Leakage (`REQ-004`, `ADR-002`):**
   - *Deterministic Guarantee:* Pure code deterministically blocks `>125w` prose, multi-question turns, mixed verdict/action paragraphs, sycophantic openers, Turn-1 conclusion outlines, and exact/normalized token/identifier/code-AST matches against committed `modelSolution`.
   - *Honest Floor:* Pure code **cannot** guarantee 100% recall against subtle paraphrased semantic leakage (e.g., an LLM indirectly hinting the algorithmic trick in novel prose without reusing solution tokens) without invoking an auxiliary LLM verifier/judge (which adds latency and its own false-positive/negative variance).
2. **`[HONEST-FLOOR]` Opaque External CLI Provider Streams (`REQ-005`, `ADR-002`):**
   - *Deterministic Guarantee:* Buffering learner-facing `text` at `src/server/pi/ui-stream.ts` prevents unvalidated tokens from rendering in the browser for Pi, Claude Code CLI, ChatGPT bridge, and Antigravity ACP alike.
   - *Honest Floor:* The host cannot control internal token generation inside external CLI binaries before `message_end`, and an external CLI provider may refuse a revision turn (e.g., Claude Code Issue #474). The guaranteed ceiling is **1 revision attempt + deterministic regex/length fallback**, not guaranteed eloquent LLM self-repair.
3. **`[HONEST-FLOOR]` Open-Ended Spoken / Free-Text Concept Synthesis Grading (`REQ-013`, `REQ-014`):**
   - *Deterministic Guarantee:* Deterministic keyword/alias/proposition matching reliably flags explicitly covered vs omitted KG terms and captures blank-slate recall without transcript peeking.
   - *Honest Floor:* Pure code **cannot** deterministically grade semantic accuracy, causal nuance, or misconceptions in free-form speech/prose; final confirmation requires human self-check against the side-by-side KG proposition diff (optionally augmented by a clearly labeled non-deterministic LLM rubric check).
4. **`[HONEST-FLOOR]` Java/DSA Execution Isolation & Host JDK Availability (`REQ-020`, `REQ-021`, `ADR-003`):**
   - *Deterministic Guarantee:* Strict binary allowlisting (`javac`/`javap`/`java`), scrubbed `env`, `-Xmx256m`, `<=15s` timeout + `-pgid` `SIGKILL`, `64 KiB` output cap, and `0700` `mkdtemp` cleanup work deterministically on any Linux host with a JDK.
   - *Honest Floor:* If a JDK is absent or removed from `PATH`, execution fails closed (`blocked_env`). If Linux kernel/AppArmor policies restrict unprivileged user namespaces for `bwrap`/`unshare`, network+FS isolation degrades to `process_hardened_only` with a mandatory visible warning banner — not a silent illusion of kernel-level containment.
