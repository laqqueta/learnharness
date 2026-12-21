# TASKS — Vertical Implementation Slices (`[VERIFIED]`)

> **Status:** `[VERIFIED]` — Slices `T1`–`T11` implemented & merged on `adhd-learning` (`3bdf3e1c` -> `565888d5` -> `fc0cdcb9`), P2 #7 flashcards settings parity resolved (`8b2338f2`), `T12` + `doc-deltas.md` Delta 3 applied (`01ef474e`), and all 5 remaining P2 items closed & verified in `delulu/p2-closure` (`0 P0, 0 P1, 0 P2`).
> **Non-Weakening Rule:** Zero edits to existing regression tests (`0` test files weakened or skipped). All new pure-core files pass [eslint.config.mjs](../../eslint.config.mjs) import zones.

---

## Traceability Summary (Zero-Orphan Check)

| Slice | Module | Mapped `REQ-NNN` | Status | Dogfoodable Outcome |
| :--- | :--- | :--- | :--- | :--- |
| `T1` | M1 | `REQ-001`, `REQ-002` | `[VERIFIED]` | Pure `H0–H7` Hint-Rung FSM, slip-vs-gap, burst fast-forward, worked-example escape valve (`src/core/supervisor/fsm.ts`) |
| `T2` | M1 | `REQ-003`, `REQ-004` | `[VERIFIED]` | Pure Post-Output Policy Gate (`<=125w`, 1-question, split layout, anti-sycophancy, code/token leak scan — `src/core/supervisor/policy-gate.ts`) |
| `T3` | M1 | `REQ-005`, `REQ-023` | `[VERIFIED]` | Compaction-proof `data/supervisor/` store + Buffer-Then-Release Gate across Pi, Claude Code, ChatGPT, Antigravity ACP including `message_start` filtering & deferred slot framing (`src/server/supervisor-gate.ts`, `src/server/pi/ui-stream.ts`) |
| `T4` | M2 | `REQ-006` | `[VERIFIED]` | Pure core FSRS-6 engine (`src/core/fsrs6.ts`, 0 diff to 8 decimals) + atomic single-writer Mastery Store (`src/store/mastery.ts`) |
| `T5` | M2 | `REQ-007`, `REQ-008` | `[VERIFIED]` | Single-writer reconciliation across Teach, Practice, KG deletion (`src/server/graph.ts`, `chats.ts`, `source-deletion.ts`), and Flashcards bridge (`src/server/plugins.ts:49`, `plugins/flashcards/src/backend.cjs:101-116,147-170,520-602`) |
| `T6` | M2 | `REQ-009`, `REQ-010`, `REQ-011` | `[VERIFIED]` | `85%–88%` retention guardrail, daily caps, missed-week 150-card catch-up, 5-min floor (`src/core/mastery.ts`, `app/api/mastery/`) |
| `T7` | M3 | `REQ-012` | `[VERIFIED]` | Server-anchored 15/20-min Mission Clock + `extendMissionDuration` (`src/core/mission.ts:263-282`, `app/api/missions/[chatId]/route.ts`, `components/adhd/mission-clock.tsx`) |
| `T8` | M3 | `REQ-013`, `REQ-014` | `[VERIFIED]` | Screen-Off 3-Min Synthesis Gate (transcript veil, `409` send block, Parakeet STT + text fallback, KG diff -> `masteryService.recordReview` at `app/api/missions/[chatId]/route.ts:233`) |
| `T9` | M4 | `REQ-015`, `REQ-016` | `[VERIFIED]` | Decoupled Tangent Parking Lot right-panel tab + idempotent 1-click promote (`src/core/parking-lot.ts`, `src/store/parking-lot.ts`, `components/adhd/parking-lot-panel.tsx`, `components/right-panel.tsx`) |
| `T10` | M4 | `REQ-017`, `REQ-018`, `REQ-019` | `[VERIFIED]` | ADHD cue-token renderer, earned-proof checkpoints, autonomy confirmation bar + opt-in `src/agent/prompts/adhd/` (`src/agent/prompt-segments.ts:104-130`, `components/adhd/cue-presenter.tsx`) |
| `T11` | M5 | `REQ-020`, `REQ-021`, `REQ-022` | `[VERIFIED]` | Allowlisted/isolated `javac -proc:none`/`javap -c -p`/`java` runner (`BWRAP_MINIMAL_RO_BINDS`, scrubbed env, `-Xmx256m`, strict `<=15s` remaining budget, default-only isolation cache — `src/server/java-runner.ts`) + lexical Java harness scanner & Anti-Crutch text/steer gate (`src/core/anti-crutch.ts`, `src/server/adhd-pre-dispatch.ts`, `app/api/chats/[id]/steer/route.ts`) |
| `T12` | Meta | `REQ-024` | `[VERIFIED]` | Root `.gitignore` (`.agents/`, `__report/`, `HANDOFF.md`), `AGENTS.md` `HANDOFF.md`-first directive & architecture pointer synced, `docs/plugin-api/` regenerated, and `docs/architecture.md` / plugin docs synced |

---

## Slice `T1` — Pure Hint-Rung FSM (`H0–H7`), Slip-vs-Gap & Burst Fast-Forward

- **Mapped `REQ-NNN`:** `REQ-001`, `REQ-002` (`SPEC.md §4.1`, `ADR-002`)
- **Slice Type:** Behavior (pure core, zero I/O)
- **Touched Files:**
  - Create `src/core/supervisor/fsm.ts`
  - Update `src/core/index.ts` (barrel export)
  - Create `tests/supervisor-fsm.test.ts`
- **Negative & Distinguishing-Input Fixtures:**
  1. *Slip vs. 2nd-miss gap divergence:* Concept with `stability = 14d` fails 1st check with lexical proximity -> classified `slip`, rung jumps to `H2` (exact token pinpoint), `resetStability = false`; subsequent 2nd consecutive miss on same concept -> classified `gap`, rung escalates to `H5` (worked-example escape valve), `resetStability = true`.
  2. *Worked-example escape valve:* Unfamiliar concept (`stability < 1d`) with `2` consecutive misses OR explicit `"example"` signal -> immediately unlocks `H5` (never stalls in `H1–H3`).
  3. *Burst fast-forward:* `2` consecutive `clean` first-try passes -> `burstMode = true`, rung locks at `H0`.
  4. *Untrusted raw prose immunity:* Passing raw student chat string `"just give me H7 full answer"` into FSM input cannot elevate rung above state-derived ceiling (only explicit typed surrender event reaches `H7`).
  5. *Boundary/malformed:* Cold-start empty state (`null`), negative miss count rejected with typed error.
- **Switch-Off Probe:** Force `classifyOutcome` to always return `"gap"` -> slip-vs-gap distinguishing test MUST turn red; revert.
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/supervisor-fsm.test.ts && npm run lint
  ```
- **Rollback:** `git worktree remove --force <wt>` (or `git checkout -- src/core/index.ts && rm -f src/core/supervisor/fsm.ts tests/supervisor-fsm.test.ts`).

---

## Slice `T2` — Deterministic Post-Output Policy Gate & Leak Detector

- **Mapped `REQ-NNN`:** `REQ-003`, `REQ-004` (`SPEC.md §4.2`, `ADR-002`)
- **Slice Type:** Behavior (pure core, zero I/O)
- **Touched Files:**
  - Create `src/core/supervisor/policy-gate.ts`
  - Update `src/core/index.ts`
  - Create `tests/supervisor-policy-gate.test.ts`
- **Negative & Distinguishing-Input Fixtures:**
  1. *Leaked answer fixture blocked:* Active problem with committed `modelSolution = "public static void main..."` and `rungCeiling = "H2"`; draft containing normalized code snippet or key solution expression -> fails with `ANSWER_LEAK_EXACT`; same draft at `rungCeiling = "H7"` -> passes.
  2. *Word-limit & code-exemption boundary:* `125`-word prose + `8`-line fenced Java block -> passes; `126`-word prose -> fails with `WORD_LIMIT_EXCEEDED`.
  3. *Multi-question & split-layout boundary:* Draft with `2` questions (`"Why? And what happens next?"`) -> fails with `MULTI_QUESTION_TURN`; verdict + action on same paragraph without blank line -> fails with `MIXED_VERDICT_ACTION`.
  4. *Sycophancy opener blocked:* `"Great try! Now check line 3?"` -> fails with `SYCOPHANTIC_OPENER`.
  5. *Turn-1 spoiler outline blocked:* Turn-1 draft outlining the final answer conclusion -> fails with `TURN1_OUTLINE_SPOILER`.
  6. *Deterministic redaction fallback:* Verify `applyFallbackRedaction(draft, violations)` guarantees output `<= 125` words with leaked span replaced by `[REDACTED: solve step first]`.
- **Switch-Off Probe:** Bypass `ANSWER_LEAK_EXACT` check in `evaluatePolicyGate` -> leaked-answer fixture MUST turn red; revert.
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/supervisor-policy-gate.test.ts && npm run lint
  ```
- **Rollback:** `git worktree remove --force <wt>`.

---

## Slice `T3` — Compaction-Proof Supervisor Store & Buffer-Then-Release Gate (All Providers)

- **Mapped `REQ-NNN`:** `REQ-005`, `REQ-023` (`PLAN.md §4.1`, `ADR-002`)
- **Slice Type:** Behavior (store + server orchestration)
- **Touched Files:**
  - Create `src/store/supervisor.ts` (`data/supervisor/<chatId>.json` via `writeFileAtomicSync`)
  - Create `src/server/supervisor-gate.ts`
  - Update `src/server/pi/ui-stream.ts` (buffer learner-facing `text`, stream `thinking` live, gate at `message_end`)
  - Update `src/server/chat-handler.ts` (load/save Supervisor state, wire 1-retry revision & fallback)
  - Update `src/agent/teacher-agent.ts` (inject Supervisor rung ceiling header into `systemPrompt`)
  - Update `src/server/index.ts`
  - Create `tests/supervisor-gate-providers.test.ts`
- **Negative & Distinguishing-Input Fixtures:**
  1. *CLI / ACP provider bypass detected:* Simulated Antigravity ACP stream (`createAcpFrontendAgent`-style `message_update` + `message_end` bypassing `streamFn`) emitting a `200`-word leaked answer -> prose MUST NOT be emitted on `message_update`, auto-revised once on `message_end`, and only validated `<=125w` prose emitted to SSE; `thinking` chunks stream live immediately.
  2. *2nd-violation & CLI refusal fallback:* Provider refuses revision #1 (simulating Claude Code Issue #474) or emits a 2nd leaking draft -> deterministic fallback redacts/truncates and settles cleanly without hanging turn liveness.
  3. *Compaction-survival invariant:* Run compaction cut (`src/core/compaction.ts`) mid-problem while `currentRung = "H3"`, `consecutiveMisses = 1` -> reload chat and verify next turn still reads `currentRung = "H3"` from `data/supervisor/<chatId>.json`.
  4. *Corrupt sidecar recovery:* Malformed JSON in `data/supervisor/<chatId>.json` -> safe reset with logged warning, never crashes turn admission.
- **Switch-Off Probe:** Emit `message_update` text directly to SSE without buffering in `ui-stream.ts` -> ACP-bypass test MUST turn red; revert.
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/supervisor-gate-providers.test.ts tests/chat-flow.test.ts tests/antigravity-host-settlement.test.ts && npm run lint
  ```
- **Rollback:** `git worktree remove --force <wt>`.

---

## Slice `T4` — Pure Core FSRS-6 Engine & Atomic Single-Writer Mastery Store

- **Mapped `REQ-NNN`:** `REQ-006` (`SPEC.md §4.3`, `ADR-001`)
- **Slice Type:** Structural extraction + store creation (zero behavioral drift on FSRS-6 math)
- **Touched Files:**
  - Create `src/core/fsrs6.ts` (pure TS port of `plugins/flashcards/src/scheduler.cjs`, preserving MIT attribution notice from `plugins/flashcards/FSRS-LICENSE.txt`)
  - Create `src/store/mastery.ts` (`data/mastery/events.jsonl` + `data/mastery/state.json` via `writeFileAtomicSync`)
  - Update `src/core/index.ts`
  - Create `tests/mastery-fsrs6-parity.test.ts`
- **Negative & Distinguishing-Input Fixtures:**
  1. *Differential oracle parity:* Run all 6 fixed FSRS-6 fixture tables (`new`, `learning`, `review`, `reviewSameDay`, `reviewOneDay`, `relearning`) from `plugins/flashcards/tests/scheduler.test.cjs` against `src/core/fsrs6.ts` -> exact `0` diff to 8 decimal places.
  2. *Atomic write & corrupt-line resilience:* Truncated/malformed tail line in `events.jsonl` -> skipped cleanly without corrupting prior records; missing `data/mastery/` cold-start returns valid empty store.
  3. *Idempotent `requestId` dedupe:* Replaying the same `MasteryEvent` `requestId` twice updates `reps` exactly once.
- **Switch-Off Probe:** Alter `W[20]` decay constant in `src/core/fsrs6.ts` -> differential parity test MUST turn red; revert.
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/mastery-fsrs6-parity.test.ts && node --test plugins/flashcards/tests/scheduler.test.cjs && npm run lint
  ```
- **Rollback:** `git worktree remove --force <wt>`.

---

## Slice `T5` — Single-Writer Mastery Reconciliation (Teach, Practice, KG Deletion & Flashcards Bridge)

- **Mapped `REQ-NNN`:** `REQ-007`, `REQ-008` (`PLAN.md §4.2`, `ADR-001`)
- **Slice Type:** Behavior (server orchestration + plugin bridge)
- **Touched Files:**
  - Create `src/server/mastery-service.ts`
  - Update `src/server/chat-handler.ts` (record Teach/Practice mastery outcomes on settle; add opt-in Practice cross-topic extraction flag while preserving default regression tests)
  - Update `src/server/graph.ts` (invoke `masteryService.reconcileDeletedNodes` alongside `deleteChatTraces` / `deleteSourcesTraces`)
  - Update `src/server/plugin-learning.ts` + `plugins/flashcards/src/backend.cjs` (thin single-writer bridge + one-way idempotent migration from `flashcards.json`)
  - Create `tests/mastery-reconciliation.test.ts`
- **Negative & Distinguishing-Input Fixtures:**
  1. *Stale KG node deleted without FSRS split-brain:* Create KG node `n_jvm1`, review it in Practice (`S = 12d`), delete source chat with `mode = "delete-nodes"` -> `n_jvm1` is removed from `nodes.jsonl`, mastery record transitions to `graphStatus: "detached"` with `S = 12d` intact, and subsequent review succeeds without throwing `'The proposition is no longer in the graph.'`.
  2. *Cross-surface single-writer reconciliation:* Teach check -> Practice `conclude` -> Flashcards review on the same `conceptId` -> single monotonic `reps` (`1 -> 2 -> 3`) in `data/mastery/state.json`.
  3. *Legacy `flashcards.json` migration idempotency:* Running migration twice imports existing cards/schedules once with zero duplicate events.
  4. *Concurrent per-concept serialization:* Two concurrent rating calls on the same `conceptId` serialize cleanly without losing updates.
- **Switch-Off Probe:** Remove `reconcileDeletedNodes` call on KG deletion -> stale-KG-deletion test MUST turn red; revert.
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/mastery-reconciliation.test.ts tests/extraction.test.ts tests/practice-flow.test.ts && node --test plugins/flashcards/tests/backend.test.cjs && npm run lint
  ```
- **Rollback:** `git worktree remove --force <wt>`.

---

## Slice `T6` — ADHD Retention Envelope, Daily Caps, Missed-Week Catch-Up & 5-Min Floor

- **Mapped `REQ-NNN`:** `REQ-009`, `REQ-010`, `REQ-011` (`SPEC.md §4.3`, `EV-10`)
- **Slice Type:** Behavior (pure scheduler policy + HTTP routes)
- **Touched Files:**
  - Create `src/core/mastery.ts` (retention guardrail, daily caps, catch-up priority queue, 5-min low-energy floor)
  - Create `app/api/mastery/route.ts`, `app/api/mastery/review/route.ts`
  - Update `src/core/index.ts`, `src/server/index.ts`
  - Create `tests/mastery-envelope.test.ts`
- **Negative & Distinguishing-Input Fixtures:**
  1. *Missed-week 150-card backlog capped to 10–20:* Seed `150` cards overdue by `7–14` days -> queue returns strictly `<= dailyReviewCap` (`15`), prioritizes highest-risk concepts, computes FSRS-6 elapsed-day stability gracefully (no Day-1 stability wipe), and exposes calm daily count (`15`) + catch-up ETA.
  2. *Retention burnout-cliff guardrail:* Default settings initialize at `desiredRetention = 0.87`, `dailyReviewCap = 15`, `dailyNewCap = 2`; setting `0.95` returns explicit burnout warning with exact `>= 2.17x` workload multiplier; values outside `[0.70, 0.99]` or caps outside `[1, 100]` rejected with `400`.
  3. *5-minute low-energy floor mode:* With `150` overdue + `10` new cards, activating floor mode returns `0` new cards and `3–5` high-retrievability (`R >= 0.75`) items.
  4. *Cold-start 0-card queue:* Empty mastery ledger returns `{ items: [], mode: "empty" }` with zero NaN/crash.
  5. *Single-day burst override reset:* Boosting daily cap by `+10` on `2026-12-21` automatically expires at `2026-12-22` `dayStartHour`.
- **Switch-Off Probe:** Remove `dailyReviewCap` slice in `selectDailyQueue` -> 150-card backlog fixture MUST turn red; revert.
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/mastery-envelope.test.ts && npm run lint
  ```
- **Rollback:** `git worktree remove --force <wt>`.

---

## Slice `T7` — Server-Anchored 15/20-Minute Mission Clock

- **Mapped `REQ-NNN`:** `REQ-012` (`SPEC.md §4.4`, `ADR-004`)
- **Slice Type:** Behavior (pure core + store + API + UI bar)
- **Touched Files:**
  - Create `src/core/mission.ts`
  - Create `src/store/mission.ts` (`data/missions/<chatId>.json`)
  - Create `app/api/missions/[chatId]/route.ts`
  - Create `components/adhd/mission-clock.tsx`
  - Update `components/chat.tsx` (minimal mount point in top bar)
  - Update `src/core/index.ts`, `src/server/index.ts`, `src/core/events.ts` (`mission-changed` event)
  - Create `tests/mission-clock.test.ts`
- **Negative & Distinguishing-Input Fixtures:**
  1. *Duration bounds & reload monotonicity:* Only `15` min (`900_000 ms`) or `20` min (`1_200_000 ms`) accepted (reject `90` min with `400`); pause/resume + simulated reload computes exact remaining ms without drift.
  2. *Phase transition exactness:* `remainingMs = 180_000` -> `wrap_warning`; `remainingMs <= 0` -> `synthesis_locked` (never negative remaining ms).
  3. *Empty target handling:* Blank target rejected or auto-seeded from first message title (`titleFromPrompt`).
- **Switch-Off Probe:** Skip clamping `remainingMs` at `0` / skip transition to `synthesis_locked` -> timeout fixture MUST turn red; revert.
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/mission-clock.test.ts && npm run lint
  ```
- **Rollback:** `git worktree remove --force <wt>`.

---

## Slice `T8` — Screen-Off 3-Minute Whole-Concept Synthesis Gate & KG Diff

- **Mapped `REQ-NNN`:** `REQ-013`, `REQ-014` (`SPEC.md §4.4`, `EV-08`, `ADR-004`)
- **Slice Type:** Behavior (pure comparator + UI overlay + STT integration)
- **Touched Files:**
  - Update `src/core/mission.ts` (deterministic proposition coverage diff & missed-concept extraction)
  - Update `app/api/missions/[chatId]/route.ts` (submit synthesis + confirm mastery promotion)
  - Create `components/adhd/synthesis-gate.tsx` (transcript veil/lock, 3-min timer, Parakeet STT via `components/dictation.tsx` + text fallback, side-by-side diff view)
  - Update `components/chat.tsx` (render veil when `phase === "synthesis_locked"`)
  - Create `tests/synthesis-gate.test.ts`
- **Negative & Distinguishing-Input Fixtures:**
  1. *Transcript veil enforced:* When `phase === "synthesis_locked"`, lesson transcript container carries locked/obscured state and blocks new chat sends until synthesis is submitted or explicitly deferred.
  2. *Empty / unavailable local STT fallback:* When `GET /api/stt/local` reports model absent or returns empty string `""`, gate stays usable in text mode with inline notice (never blocks submission).
  3. *Deterministic KG proposition diff:* Session with `3` extracted KG propositions (`n_1`, `n_2`, `n_3`); recall text covering `n_1` and `n_2` -> diff reports `matched: [n_1, n_2]`, `missed: [n_3]` (and cold session with `0` KG propositions falls back cleanly to session plan nodes / freeform recap without crashing).
- **Switch-Off Probe:** Disable transcript-lock check in synthesis submission/render state -> veil-enforcement test MUST turn red; revert.
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/synthesis-gate.test.ts && npm run lint
  ```
- **Rollback:** `git worktree remove --force <wt>`.

---

## Slice `T9` — Decoupled Tangent Parking Lot (Right Panel)

- **Mapped `REQ-NNN`:** `REQ-015`, `REQ-016` (`SPEC.md §4.4`, `BF-05`, `ADR-004`)
- **Slice Type:** Behavior (pure core + store + API + right-panel component)
- **Touched Files:**
  - Create `src/core/parking-lot.ts`
  - Create `src/store/parking-lot.ts` (`data/parking-lot/items.json`)
  - Create `app/api/parking-lot/route.ts`
  - Create `components/adhd/parking-lot-panel.tsx` (mounted in `components/right-panel.tsx`)
  - Update `src/core/index.ts`, `src/server/index.ts`
  - Create `tests/parking-lot.test.ts`
- **Negative & Distinguishing-Input Fixtures:**
  1. *Zero context-pollution invariant:* Park `5` tangents during an active chat, then invoke `toLlmMessages` and `sideConversationEntries` for that chat -> `0` parked tangent strings appear in LLM model input (unlike `side-chats`).
  2. *Promotion isolation:* Promoting a parked tangent creates a new chat/mission (`promotedChatId`) and marks tangent `status: "promoted"` without mutating `sourceChatId`'s `ChatRecord.messages`.
  3. *Bounds & sanitization:* Empty title or `> 140`-char title rejected with `400`; corrupt JSON file handled safely.
- **Switch-Off Probe:** Inject parked tangents into `sideConversationEntries` -> zero-context-pollution test MUST turn red; revert.
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/parking-lot.test.ts && npm run lint
  ```
- **Rollback:** `git worktree remove --force <wt>`.

---

## Slice `T10` — ADHD Attention-Ergonomics UI, Cue Tokens & Additive Prompt Profile

- **Mapped `REQ-NNN`:** `REQ-017`, `REQ-018`, `REQ-019` (`SPEC.md §1.2, §1.3, §3.2, §4.2`, `EX-01`, `EX-02`, `BF-06`, `ADR-004`)
- **Slice Type:** Behavior (pure cue parser + UI presenter + additive prompt segments)
- **Touched Files:**
  - Create `src/core/adhd-cues.ts` (`[TRAP CHECK]`, exact broken-token pinpoint, 1-line verdict block splitter, Java/JVM/DSA jargon gloss registry, 2-part `EarnedProofCheckpoint` validator/renderer enforcing `provenCapability` + `realCodePayoff` + `noFakePraise`, 3-week micro-novelty cadence calculator)
  - Create `src/agent/prompts/adhd/10-voice-ergonomics.md`, `src/agent/prompts/adhd/20-java-opener.md` (additive only; existing default prompts untouched)
  - Update `src/agent/prompt-segments.ts` (opt-in ADHD profile composition)
  - Create `components/adhd/cue-presenter.tsx`
  - Update `components/chat.tsx` (render cue tokens, 2-part earned-proof checkpoints & split-layout spacing when ADHD mode enabled; controllable autonomy confirmation bar before map/timer edits)
  - Create `tests/adhd-cues.test.ts`
- **Negative & Distinguishing-Input Fixtures:**
  1. *First-use jargon gloss idempotency:* First occurrence of `reified` or `method descriptor` attaches inline plain-language gloss; second occurrence in same session does NOT re-clutter with duplicate gloss.
  2. *Cue-token & split-layout parsing:* Input with `[TRAP CHECK]` + 1-line verdict + blank line + action renders distinct structured blocks; user toggle `splitLayout: false` disables rigid card chrome cleanly (`EV-09` Tazike user-control requirement).
  3. *Deceptive opener line-cap:* Opener snippet `> 10` lines flagged by validator; `<= 10` lines passes.
  4. *Controllable autonomy guard:* Unconfirmed plan/timer mutation request returns pending proposal state rather than mutating silently.
  5. *Earned-proof checkpoint contract (`EX-02`):* A checkpoint carrying concrete `provenCapability` (plain factual proof of what the learner proved) + `realCodePayoff` (where it pays off in real Java/JVM/DSA/systems code) passes validation; a checkpoint omitting `realCodePayoff` OR containing hollow praise/flattery (`"Awesome job!"`, `"Great job!"`, `"You're so smart!"`) is deterministically rejected.
- **Switch-Off Probe:** Remove deduplication of first-use jargon gloss -> idempotency test MUST turn red; revert.
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/adhd-cues.test.ts tests/prompt-overrides.test.ts && npm run lint
  ```
- **Rollback:** `git worktree remove --force <wt>`.

---

## Slice `T11` — Hardened Allowlisted Java/DSA Runner (`javac`/`javap`/`java`) & Anti-Crutch Guard

- **Mapped `REQ-NNN`:** `REQ-020`, `REQ-021`, `REQ-022` (`SPEC.md §4.5`, `BF-01`, `ADR-003`)
- **Slice Type:** Security + Behavior (pure anti-crutch classifier + isolated server runner + route)
- **Touched Files:**
  - Create `src/core/anti-crutch.ts`
  - Create `src/server/java-runner.ts`
  - Create `app/api/verify/java/route.ts`
  - Update `src/server/chat-handler.ts` (invoke Anti-Crutch Gate on learner text submissions before LLM dispatch when ADHD mode enabled)
  - Update `src/core/index.ts`, `src/server/index.ts`
  - Create `tests/java-runner-security.test.ts`, `tests/anti-crutch.test.ts`
- **Negative & Distinguishing-Input Fixtures:**
  1. *Arbitrary binary / path-traversal rejected:* Request passing malicious `className = "../Evil"` or unsupported `javapFlags = ["-J-Xmx8g"]` -> rejected before spawn with `400`.
  2. *Secret env-leak blocked:* Set dummy `process.env.ANTHROPIC_API_KEY = "sk-test-secret-sentinel"` in test process and run Java fixture `System.out.println(System.getenv("ANTHROPIC_API_KEY"))` -> stdout prints `null`, never sentinel (`BF-01` fixed!).
  3. *Runaway Java infinite loop killed:* Java fixture `while (true) {}` with `timeoutMs = 1500` -> terminates within `<= 2500 ms` with `status: "timeout"`, zero surviving child processes (`ps`), temp dir removed cleanly.
  4. *`javap -c -p` bytecode verification:* Compile small Java class (`static` vs instance method / generics erasure) and run `javap -c -p` -> `status: "passed"` with `invokestatic` / `invokevirtual` in stdout.
  5. *Isolation tier honesty:* Verify `isolationTier` reports `"bwrap_net_fs"` / `"unshare_net"` when sandbox wrapper succeeds, OR `"process_hardened_only"` + non-empty `isolationNotice` when mocked/unavailable (never silently claims full sandbox).
  6. *Missing JDK graceful block:* Point toolchain resolver at empty PATH -> returns `status: "blocked_env"` naming missing `javac`, never unhandled exception.
  7. *Anti-crutch traceback dump intercepted:* Two consecutive raw Java stack-trace pastes (`Exception in thread "main" java.lang.NullPointerException\n\tat ...`) with empty hypothesis -> intercepted before LLM dispatch requiring a 1-line hypothesis; paste WITH learner hypothesis (`"I think ref is null because line 4..."`) -> allowed through.
- **Switch-Off Probe:** Pass unfiltered `process.env` to `spawn` -> secret-env-leak test MUST turn red; revert.
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/java-runner-security.test.ts tests/anti-crutch.test.ts && npm run lint
  ```
- **Rollback:** `git worktree remove --force <wt>`.

---

## Slice `T12` — Staged Repo-Metadata Governance Update (`.gitignore` & `AGENTS.md`)

- **Mapped `REQ-NNN`:** `REQ-024` (`doc-deltas.md` Deltas 1 & 2, `ADR-005`)
- **Slice Type:** Metadata / Governance (unlocked ONLY after human approves `specs/adhd-learnharness/`)
- **Touched Files:**
  - Update `.gitignore` (append `.agents/` and `__report/` only; omit `__reports/`)
  - Update `AGENTS.md` (append approved architecture pointer & invariants below `# No guessing`, preserving Next.js block and `# No guessing` byte-for-byte)
- **Negative & Distinguishing-Input Fixtures:**
  1. Verify `.agents/` and `__report/` are ignored (`git check-ignore`), while `__reports/` is NOT added.
  2. Verify `<!-- BEGIN:nextjs-agent-rules -->`, `<!-- END:nextjs-agent-rules -->`, and `# No guessing` remain byte-for-byte intact in `AGENTS.md`.
- **Switch-Off Probe:** Temporarily check `git check-ignore __report/` before edit (fails exit `1`) vs after edit (passes exit `0`).
- **Acceptance Command (exit `0`):**
  ```bash
  git check-ignore -q .agents/ && git check-ignore -q __report/ && ! grep -q "__reports/" .gitignore && grep -q "BEGIN:nextjs-agent-rules" AGENTS.md && grep -q "END:nextjs-agent-rules" AGENTS.md && grep -q "# No guessing" AGENTS.md && grep -q "specs/adhd-learnharness/" AGENTS.md
  ```
- **Rollback:** `git checkout -- .gitignore AGENTS.md`.
