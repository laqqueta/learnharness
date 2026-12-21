# PLAN — ADHD-Optimized LearnHarness Architecture (`[VERIFIED]`)

> **Status:** `[VERIFIED]` — Architectural blueprint implemented & verified on `adhd-learning` (`3bdf3e1c` -> merge `565888d5` -> P1-fix `fc0cdcb9` -> P2 #7 `8b2338f2` -> `01ef474e` -> P2 closure `delulu/p2-closure`; `0` new npm dependencies, `0` merge-introduced test regressions, `0 P0 / 0 P1 / 0 P2`).
> **Spec Reference:** [SPEC.md](./SPEC.md) (`REQ-001`..`REQ-024`)
> **Decision Records:** [ADR-001](./decisions/ADR-001-core-mastery-single-writer.md), [ADR-002](./decisions/ADR-002-buffer-then-release-policy-gate.md), [ADR-003](./decisions/ADR-003-java-sandbox-isolation.md), [ADR-004](./decisions/ADR-004-core-ui-web-electron-parity.md), [ADR-005](./decisions/ADR-005-metadata-staging-and-freeze.md).

---

## 1. Architecture Crucible Gates

### 1.1 3-Scale Architectural Reframing
- **Primary Axis:** Total Systematization (Deterministic Non-LLM Policy, Mastery & Execution Enforcement across all 5 modules).
- **Reasonable `[Banned]`:** Edit `src/agent/prompts/*` with ADHD prose tips, lower `plugins/flashcards` retention slider manually to `0.87`, and use a phone timer outside the app. Leaves `33.3%` prompt leakage (`EV-03`), unlimited overdue queues, Practice/KG split-brain (`BF-04`), and unsandboxed arbitrary-binary execution (`BF-01`) intact.
- **Ambitious:** Add prompt overrides + a flashcards daily cap + a UI timer plugin, leaving Antigravity ACP unguarded, Practice disconnected from FSRS-6, and `runner.ts` inheriting `process.env`.
- **One-Shot Perfectionist Bar (Target):** 100% deterministic non-LLM enforcement of hint-rung FSM (`H0–H7`), `<=125w` / split-layout / code-leak policy gating across **all** providers (Pi, Claude Code, ChatGPT, Antigravity ACP), single-writer FSRS-6 mastery ledger reconciling Teach + Practice + KG deletions + Flashcards, server-anchored mission clock + screen-off synthesis gate + decoupled Tangent Parking Lot, and allowlisted/isolated `javac`/`javap`/`java` verification with anti-crutch gating — zero new npm dependencies and zero weakening of existing tests.

### 1.2 Physical-Limit Floor (Paper-Only Analytical Bounds)

| Subsystem | Theoretical Floor / Bound | Current Baseline Cost | Target Budget |
| :--- | :--- | :--- | :--- |
| Policy Gate (regex + word count + AST/token leak scan on `<=2 KB` prose) | `< 1 ms` CPU in V8 (`O(N)` single pass) | `0 ms` (absent; `33.3%` prompt leak) | `<= 5 ms` p99 per turn |
| Buffer-then-release extra latency | `0 ms` extra model RTT on pass; `+1` short revision RTT (`~1–3 s`) only on violation | Live stream with leaks | `<= 5 ms` on clean turn; `<= 1` revision retry |
| FSRS-6 single-writer ledger append + snapshot (`10,000` concepts) | `< 2 ms` JSONL append + `< 10 ms` atomic snapshot (`~3 MB` at `~300 B`/record) | Split `nodes.jsonl` + `flashcards.json` | `< 15 ms` p99 sync write |
| `javac` + `java` cold-start (OpenJDK 25.0.2 single-file class) | `~350–700 ms` `javac` + `~120–250 ms` `java` + `~15 ms` `bwrap` | `30,000 ms` ceiling, unsandboxed | `<= 15,000 ms` hard kill, `<= 256 MiB` JVM heap, `<= 64 KiB` output |
| Local Parakeet STT synthesis transcription (`3-min` speech) | Bounded by local ONNX worker (`src/server/local-stt/worker.cjs`) | Existing batch route `app/api/stt/local/` | Zero cloud RTT; graceful text fallback if model absent |

### 1.3 Top-3 Banned Consensus Approaches
1. **Prompt-only / `SKILL.md`-only pedagogy tuning:** Forbidden as primary enforcement. Empirical ceiling is `33.3%` leakage (`EV-03`) and `58%` single-question compliance. Prompts express tone/voice only; invariants live in `src/core/supervisor/` + `src/server/pi/ui-stream.ts`.
2. **Parallel duplicate mastery store or external app stack (Anki/Obsidian):** Forbidden. Splits truth across disconnected files and recreates overdue guilt walls (`BF-04`). Single-writer core Mastery Service (`data/mastery/`) reconciles all surfaces.
3. **Core-rewrite / big-bang fork:** Forbidden. Preserve `@earendil-works/pi-agent-core`, `POST /api/chat`, `GET /api/chats/[id]/stream`, `src/store/atomic-write.ts`, and Plugin API v1. Extend only at verified hard-blocker seams (`ADR-001`..`ADR-004`).

### 1.4 TRIZ / Inversion Eliminations
- **Contradiction (Streaming Latency vs. Zero Answer Leakage):** Resolved by separating in *type*: stream `thinking` tokens immediately so ADHD learners get instant responsiveness (`EV-01` latency finding in StudentBench), while buffering only learner-facing `text` until `message_end` policy validation (`ADR-002`).
- **Contradiction (Micro-Steps for Working Memory vs. Whole-Concept 2-Day Retention):** Resolved by separating in *time*: enforce `<=125w` / `4–5`-line micro-chunks during the 15–20 min active mission, then invert the screen at `T=0` into a blank-slate 3-min whole-concept synthesis gate (`EV-08`).
- **Eliminated Layer:** Eliminated a separate Flashcards-only FSRS state copy and eliminated LLM-driven hint-rung bookkeeping inside chat history (survives compaction via `data/supervisor/<chatId>.json`).

---

## 2. Codebase & 5-Module Gap Audit (Historical Baseline @ `0f4252e2` — Closed in `fc0cdcb9`)

| Module | Capability | Status | Observed Evidence (`path:line`) | Gap to Close |
| :--- | :--- | :--- | :--- | :--- |
| **M1: Policy Core** | Tool-call hook seam (`beforeToolCall`/`afterToolCall`) | **Partial** | [src/agent/narration-guard.ts:62-81](../../src/agent/narration-guard.ts#L62-L81), [src/agent/teacher-agent.ts:357-365](../../src/agent/teacher-agent.ts#L357-L365) | Only checks Claude `send_to_user` narration; no `H0–H7` FSM, no slip/gap classifier, no burst streak. |
| **M1: Policy Core** | Hint ladder & worked-example escape valve | **Broken (Prompt-only)** | [src/agent/tools/practice.ts:12-13](../../src/agent/tools/practice.ts#L12-L13), [src/agent/prompts/practice/10-doctrine.md:87,112](../../src/agent/prompts/practice/10-doctrine.md#L87) | Hard-coded rigid Socratic prose explicitly banning worked-example reveals after misses. |
| **M1: Policy Core** | Pre-/Post-output gate (`<=125w`, split layout, leak check) | **Missing** | [src/server/pi/ui-stream.ts:250-275](../../src/server/pi/ui-stream.ts#L250-L275), [src/agent/prompts/shared/40-formatting.md:1-3](../../src/agent/prompts/shared/40-formatting.md#L1-L3) | Prose streams straight through with `"documents, not chat messages"` formatting bias. |
| **M1: Policy Core** | Provider-uniform interception (Pi, Claude Code, ChatGPT, ACP) | **Partial** | [src/agent/app-agent.ts:9-13](../../src/agent/app-agent.ts#L9-L13), [src/agent/claude-code/stream.ts:244](../../src/agent/claude-code/stream.ts#L244), [src/agent/antigravity/acp-agent.ts:911-940](../../src/agent/antigravity/acp-agent.ts#L911-L940), [src/agent/chatgpt-bridge.ts:1-148](../../src/agent/chatgpt-bridge.ts#L1-L148) | `streamFn` wraps Pi/Claude/ChatGPT, but Antigravity ACP bypasses `streamFn` via `createAcpFrontendAgent`. Must gate at `ui-stream.ts` + turn orchestrator. |
| **M1: Policy Core** | Compaction-proof Supervisor state | **Missing** | [src/server/compaction.ts:1-120](../../src/server/compaction.ts#L1-L120), [src/server/chat-handler.ts:1066-1097](../../src/server/chat-handler.ts#L1066-L1097) | Compaction summarizes transcript; no sidecar state exists for hint rung or streaks. |
| **M2: Mastery & FSRS-6** | Pure FSRS-6 math engine (`D/S/R`, 21 weights) | **Native** | [plugins/flashcards/src/scheduler.cjs:3-217](../../plugins/flashcards/src/scheduler.cjs#L3-L217), [plugins/flashcards/FSRS-LICENSE.txt:1-24](../../plugins/flashcards/FSRS-LICENSE.txt#L1-L24) | Extract/share as pure core TS module (`src/core/fsrs6.ts`) keeping identical fixture outputs (18/18 tests). |
| **M2: Mastery & FSRS-6** | Single-writer ledger reconciling Teach + Practice + KG + Flashcards | **Broken (Split-Brain)** | [src/core/contracts/graph.ts:8-10](../../src/core/contracts/graph.ts#L8-L10), [src/server/chat-handler.ts:1032-1041](../../src/server/chat-handler.ts#L1032-L1041), [plugins/flashcards/src/store.cjs:51-55](../../plugins/flashcards/src/store.cjs#L51-L55) | Graph is exposure-only; Practice write-back blocked (`record.kind !== "practice"`); Flashcards stores separate `flashcards.json`. |
| **M2: Mastery & FSRS-6** | KG deletion reconciliation | **Partial** | [src/core/graph-deletion.ts:138-157](../../src/core/graph-deletion.ts#L138-L157), [plugins/flashcards/src/backend.cjs:120,129,491](../../plugins/flashcards/src/backend.cjs#L120) | Deletion rewrites `nodes.jsonl`, leaving flashcards lazily `archived` and throwing on active tickets. |
| **M2: Mastery & FSRS-6** | ADHD retention (`85%–88%`), `10–20`/day review cap, catch-up, 5-min floor | **Missing** | [plugins/flashcards/src/store.cjs:51](../../plugins/flashcards/src/store.cjs#L51), [plugins/flashcards/src/backend.cjs:496-540](../../plugins/flashcards/src/backend.cjs#L496-L540) | Defaults `retention: 0.9`, `newLimit: 20`, zero daily total review cap, zero catch-up/floor mode. |
| **M3: Session & Synthesis** | 15–20 min server-anchored mission clock | **Missing** | [components/chat.tsx:1-235](../../components/chat.tsx#L1-L235), [src/core/contracts/chat.ts:1-53](../../src/core/contracts/chat.ts#L1-L53) | No mission timer or phase lock in chat schema or UI. |
| **M3: Session & Synthesis** | Local Parakeet STT dictation | **Native** | [app/api/stt/local/route.ts:1-9](../../app/api/stt/local/route.ts#L1-L9), [src/server/local-stt/http.ts:1-58](../../src/server/local-stt/http.ts#L1-L58), [components/dictation.tsx:1-88](../../components/dictation.tsx#L1-L88) | Reuse directly inside the 3-min Screen-Off Synthesis Gate; add graceful text fallback when model not downloaded. |
| **M3: Session & Synthesis** | Screen-off transcript lock + 3-min recall + KG diff | **Missing** | [src/core/graph.ts](../../src/core/graph.ts), [src/store/graph.ts:134-160](../../src/store/graph.ts#L134-L160) | Need UI veil/lock + synthesis comparator reading session's KG propositions. |
| **M4: ADHD UI** | Right-panel host with Web + Electron layout parity | **Native** | [components/right-panel.tsx:1-40](../../components/right-panel.tsx#L1-L40), [docs/architecture.md:218](../../docs/architecture.md#L218) | Reuse core right-panel container for Tangent Parking Lot tab. |
| **M4: ADHD UI** | Tangent Parking Lot decoupled from active turn context | **Broken (If reusing side-chats)** | [app/api/chats/[id]/side-chats/route.ts:1-35](../../app/api/chats/[id]/side-chats/route.ts#L1-L35), [src/server/chat-handler.ts:843-853](../../src/server/chat-handler.ts#L843-L853), [plugins/session-notes/src/backend.ts:51-96](../../plugins/session-notes/src/backend.ts#L51-L96) | Side-chats auto-inject into `contextUpdates`; Session Notes is unstructured markdown per chat. Build dedicated core Parking Lot store/panel. |
| **M4: ADHD UI** | Split layout, `[TRAP CHECK]`, broken-token pinpoint, jargon gloss, 1-line verdict, 2-part earned-proof checkpoint (`EX-01`, `EX-02`) | **Missing** | [src/agent/prompts/shared/40-formatting.md:1-7](../../src/agent/prompts/shared/40-formatting.md#L1-L7), [components/chat.tsx](../../components/chat.tsx) | Need core markdown/cue-token & `EarnedProofCheckpoint` presenter + ADHD prompt override profile. |
| **M5: Grounded Exec** | Subprocess temp dir, 64 KiB cap, POSIX process-group kill | **Partial** | [plugins/coding-questions/src/runner.ts:6-201](../../plugins/coding-questions/src/runner.ts#L6-L201), [plugins/coding-questions/src/diagnostics.ts:5-39](../../plugins/coding-questions/src/diagnostics.ts#L5-L39) | Good timeout/group-kill/UTF-8 cap, and Java syntax linting exists (`diagnostics.ts:6`), **but** leaks full `process.env`, allows arbitrary `tests.program`, and lacks memory/network/FS isolation. |
| **M5: Grounded Exec** | Allowlisted `javac`/`javap -c -p`/`java` adapter + `bwrap`/`unshare` + Anti-Crutch Gate | **Missing** | OpenJDK `25.0.2`, `/usr/bin/bwrap`, `/usr/bin/unshare` verified present on host | Build hardened Java verification adapter in `src/server/java-runner.ts` + pure anti-crutch classifier in `src/core/anti-crutch.ts`. |

---

## 3. Architectural Allocation & Import-Law Compliance

Respects [eslint.config.mjs:39-72](../../eslint.config.mjs#L39-L72) strictly:
- **`src/core/` (Pure — ZERO I/O, FS, network, clock, or `src/agent`/`src/server`/`src/store` imports):**
  - `src/core/supervisor/fsm.ts` (Hint-rung FSM `H0–H7`, slip-vs-gap classifier per `EX-01` high-IIRV dynamics, burst fast-forward)
  - `src/core/supervisor/policy-gate.ts` (`<=125w`, single-question, split-layout, sycophancy, deterministic code/token leak detector)
  - `src/core/fsrs6.ts` (Pure FSRS-6 math extracted from `plugins/flashcards/src/scheduler.cjs`)
  - `src/core/mastery.ts` (Retention envelope `0.85–0.88`, daily caps `10–20` / `1–2`, missed-week catch-up selector, 5-min low-energy floor)
  - `src/core/mission.ts` (15–20 min countdown math, phase transitions, synthesis diff coverage)
  - `src/core/parking-lot.ts` (Parked tangent validation & schema)
  - `src/core/anti-crutch.ts` (Raw traceback-dump detector, hypothesis-prompt contract & JLS §3.3 Unicode/lexical Java harness multi-declaration collision scanner)
  - `src/core/adhd-cues.ts` (`[TRAP CHECK]` explicit cue, broken-token pinpoint, jargon gloss registry, 1-line verdict parser, 2-part `EarnedProofCheckpoint` validator/renderer per `EX-01`/`EX-02`)
  - Exported via barrel `src/core/index.ts`.
- **`src/store/` (Filesystem adapters using `src/store/atomic-write.ts` — single server owner):**
  - `src/store/supervisor.ts` (`data/supervisor/<chatId>.json`)
  - `src/store/mastery.ts` (`data/mastery/events.jsonl` + `data/mastery/state.json` atomic snapshot)
  - `src/store/mission.ts` (`data/missions/<chatId>.json`)
  - `src/store/parking-lot.ts` (`data/parking-lot/items.json`)
- **`src/agent/` (Receives ports via closures — ZERO `src/server`/`src/store` imports):**
  - `src/agent/prompts/adhd/` (Voice/ergonomic prompt segments composed only when ADHD profile is active; never sole enforcement)
  - `src/agent/teacher-agent.ts` (Injects Supervisor rung directive into `systemPrompt` and `beforeToolCall` commitment checks)
- **`src/server/` (Composition, orchestration, OS process isolation):**
  - `src/server/adhd-pre-dispatch.ts` (Shared opt-in `adhdMode` pre-dispatch gate enforcing `409 synthesis_locked` and `422 anti_crutch_hypothesis_required` across `chat-handler.ts`, `jobs.ts` `prepareAndSteerChat`, and `app/api/chats/[id]/steer/route.ts`, while exempting server-originated job/probe-handoff wake steers)
  - `src/server/supervisor-gate.ts` (Buffer-then-release gate wired into `src/server/pi/ui-stream.ts` + `src/server/chat-handler.ts`, symmetrically filtering `message_start` with deferred start slot framing and `message_update` prose with 1-retry revision loop across ALL providers)
  - `src/server/mastery-service.ts` (Single-writer orchestrator hooked into Teach/Practice settlement, `src/core/graph-deletion.ts`, Synthesis confirm, and Flashcards bridge)
  - `src/server/java-runner.ts` (Allowlisted `javac -proc:none`/`javap -c -p`/`java` runner with scrubbed env, `-Xmx256m`, strict `<=15s` remaining budget across steps, `64 KiB`, default-only host isolation memoization, automatic `bwrap`/`unshare --net`)
  - Exported via barrel `src/server/index.ts`.
- **`app/api/` (Thin HTTP transport importing ONLY `@/src/core` and `@/src/server`):**
  - `app/api/mastery/route.ts`, `app/api/mastery/review/route.ts`, `app/api/missions/[chatId]/route.ts`, `app/api/parking-lot/route.ts`, `app/api/verify/java/route.ts`.
- **`components/` (Browser UI importing ONLY `@/src/core`):**
  - Mission countdown bar & Screen-Off Synthesis Gate overlay (reusing `components/dictation.tsx`), Tangent Parking Lot right-panel tab (`components/right-panel.tsx`), ADHD cue-token & split-layout transcript presenter, Anti-Crutch submission prompt.
- **`plugins/flashcards/` (Trusted local plugin — preserved API v1):**
  - Thin consumer/bridge to core Mastery Service via runtime-injected `ctx.learning.mastery` (`src/server/plugins.ts:49`, `src/server/plugin-learning.ts:47`, `plugins/flashcards/src/backend.cjs:101-116,147-170,520-602`), retiring duplicate scheduling writes and aligning `dayStartHour`/`retention` reads via `effectiveSettings(s)` while keeping its dashboard UI intact.

---

## 4. Data-Flow Diagrams

### 4.1 Provider-Agnostic Buffer-Then-Release Policy Gate (`M1`)

```mermaid
flowchart LR
    U["Learner Input"] --> AC["Anti-Crutch Guard (M5)"]
    AC -->|Blocked traceback dump| PROMPT["Require 1-line hypothesis"]
    AC -->|Allowed| FSM["Supervisor FSM (H0-H7) + data/supervisor"]
    FSM --> TURN["chat-handler -> Pi / Claude CLI / ChatGPT / ACP"]
    TURN -->|thinking_delta| SSE_LIVE["Live SSE Thinking Stream"]
    TURN -->|text_delta| BUF["Turn Prose Buffer (ui-stream.ts)"]
    BUF -->|message_end| GATE["Deterministic Policy Gate (<=125w, split, leak)"]
    GATE -->|Pass| EMIT["Release Prose to SSE + Atomic Persist"]
    GATE -->|Fail #1| REV["Auto-Revise 1x (Supervisor Principle 4)"]
    REV --> GATE2["Re-Validate Revised Prose"]
    GATE2 -->|Pass| EMIT
    GATE2 -->|Fail #2| REDACT["Deterministic Redact/Truncate + Telemetry"]
    REDACT --> EMIT
```

### 4.2 Single-Writer Mastery & Knowledge Graph Reconciliation (`M2`)

```mermaid
flowchart TD
    T["Teach Check Settle"] --> MS["Core Mastery Service (Single Writer)"]
    P["Practice Conclude Settle"] --> MS
    S["Synthesis Gate Confirm"] --> MS
    F["Flashcards Plugin Review"] --> MS
    D["KG Delete (graph-deletion.ts)"] --> MS
    MS --> FSRS["Pure FSRS-6 Engine (src/core/fsrs6.ts)"]
    FSRS --> CAP["ADHD Envelope (0.85-0.88, 10-20/d, Catch-Up, 5m Floor)"]
    MS --> LEDGER["data/mastery/events.jsonl + atomic state.json"]
    LEDGER --> BUS["ServerEvent: mastery-changed"]
```

### 4.3 Hardened Java/DSA Verification Hook (`M5`)

```mermaid
flowchart LR
    REQ["JavaVerificationRequest"] --> VAL["Validate className + Allowlist (javac/javap/java)"]
    VAL --> TMP["mkdtemp Workspace (0700)"]
    TMP --> ISO{"bwrap / unshare available?"}
    ISO -->|Yes| WRAP["bwrap --unshare-net + BWRAP_MINIMAL_RO_BINDS --bind tmp"]
    ISO -->|No| HARD["Hardened Subprocess + Degraded Banner"]
    WRAP --> EXEC["Scrubbed Env + -Xmx256m + <=15s + 64KiB Cap"]
    HARD --> EXEC
    EXEC --> CLEAN["finally: SIGKILL -pgid + rm -rf tmp"]
    CLEAN --> RES["Deterministic JavaVerificationResult"]
```

---

## 5. Hard Engineering Tradeoffs & Failure Modes

1. **Streaming UX vs. Zero-Leakage across Opaque CLI Providers (`claude-code`, `antigravity` ACP):**
   - *Tradeoff:* Buffering visible prose delays first visible text token until `message_end` (`~1–4 s`), whereas live streaming risks showing leaked solutions on screen before post-hoc redaction.
   - *Resolution (`ADR-002`):* Stream `thinking` live (immediate feedback), buffer only `text` blocks inside `runPiTurn` (`src/server/pi/ui-stream.ts:250-275`), which sits *above* both Pi `Agent` and `createAcpFrontendAgent`. If an external CLI provider refuses a revision turn (e.g., Claude Code Issue #474) or fails revision #1, fall back immediately to deterministic regex/token redaction + sentence-boundary `<=125w` truncation so the turn never hangs or leaks.
2. **Context Compaction / Reset vs. Supervisor State Survival:**
   - *Failure Mode:* `src/server/compaction.ts` replaces earlier `ChatRecord.messages` with a summary marker; if `hintRung`, `consecutiveMisses`, or `activeCommitmentHash` were derived only from active LLM context, compaction would silently reset the FSM to `H0` mid-problem.
   - *Resolution:* Store `SupervisorState` in `data/supervisor/<chatId>.json` (`writeFileAtomicSync`), independent of `toLlmMessages` compaction cuts (`REQ-023`).
3. **Knowledge Graph vs. FSRS-6 Reconciliation & Orphan/Deletion Handling:**
   - *Failure Mode:* Deleting a session with `mode=delete-nodes` (`src/core/graph-deletion.ts:138-157`) removes nodes from `nodes.jsonl`, causing `plugins/flashcards` to throw `'The proposition is no longer in the graph.'` (`backend.cjs:491`) or split-brain schedules.
   - *Resolution:* Hook `masteryService.reconcileDeletedNodes(removedIds)` synchronously after `deleteSourcesTraces` succeeds: mark affected mastery entries `graphStatus: "detached"` (retaining `D/S/R` history and reviewability as standalone concepts, or allowing user-confirmed archival) rather than deleting earned memory history or crashing tickets.
4. **False-Positive Slip Penalties vs. Variable-Attention Slips:**
   - *Failure Mode:* Treating a 1-token typo or skimmed `static` keyword on a previously stable concept (`S >= 7d`) as a full FSRS-6 lapse (`rating = 1` Again) crashes stability, inflates daily review load, and induces ADHD shame spirals.
   - *Resolution:* Grounded in `EX-01` (high-IIRV slip dynamics and blunted error salience in `SPEC.md §1.2`), classify isolated first misses on established concepts (`S >= 7d`, `consecutiveMisses === 1`, no prior gap in session) as `slip` -> advance FSM to `H2` (1-line verdict + exact broken-token pinpoint) and defer FSRS-6 lapse grading unless the learner fails a 2nd consecutive check (`gap`) or explicitly rates `Again`. Pair adversarial probing with `EX-02` 2-part `EarnedProofCheckpoint` (`provenCapability` + `realCodePayoff`, `noFakePraise`) before phase advancement (`REQ-018`).
5. **Edge-Case Matrix:**
   - **Cold-start / 0-card queue:** Mastery scheduler returns `{ items: [], mode: "empty", suggestion: "Start a 15-min Java/DSA mission" }` with zero NaN/division errors.
   - **Empty / unavailable local STT:** Synthesis Gate checks `GET /api/stt/local` (`src/server/local-stt/http.ts:22-25`); if Parakeet model is missing or returns empty transcript, disables mic with clear inline notice and focuses the blank-slate text area immediately (`REQ-013`).
   - **Missing `javac`/`javap`/`java`:** `java-runner.ts` resolves toolchain at call time and returns `status: "blocked_env"` with exact missing binary name — never throws unhandled `ENOENT` or fakes passing tests.
   - **Multi-tab / concurrent writer race:** Follows LearnHarness's documented **one server owner per data profile** invariant ([docs/architecture.md:184](../../docs/architecture.md#L184)), serializing per-chat Supervisor/Mastery writes via an in-process per-key promise queue + `writeFileAtomicSync` + optimistic `revision`/`requestId` idempotency.

---

## 6. Dependency Justification Budget (Paper-Only)

| New Dependency | Stdlib / Existing Alternative | Blast-Radius Cost | ADR Ref |
| :--- | :--- | :--- | :--- |
| *(None — `0` new npm packages)* | Pure TS FSRS-6 math (`plugins/flashcards/src/scheduler.cjs`), Node `node:child_process`/`node:crypto`/`node:fs`, existing `sherpa-onnx-node` Parakeet STT, existing `zod`/`typebox`, host `bwrap`/`unshare` + OpenJDK `25.0.2`. | `0 B` bundle delta, `0` supply-chain surface. | `ADR-001`, `ADR-003` |
