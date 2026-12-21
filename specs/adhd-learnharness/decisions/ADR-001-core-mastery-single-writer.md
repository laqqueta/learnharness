# ADR-001: Core Single-Writer Mastery Service & FSRS-6 Extraction

- **Status:** `[VERIFIED]` (Implemented & verified on `adhd-learning`, including P2 #7 `dayStartHour`/`retention` read parity via `effectiveSettings(s)` in `plugins/flashcards/src/backend.cjs:108-116,147-170,520-602` and P2 #1 JSDoc + `docs/plugin-api/plugins.md` parity for optional writable `ctx.learning.mastery`)
- **Context & Constraints:**
  - `src/core/contracts/graph.ts:8-10` and `src/server/chat-handler.ts:1032-1041` keep the Knowledge Graph exposure-only and block Practice sessions (`record.kind !== "practice"`).
  - `plugins/flashcards/src/scheduler.cjs:3-217` already implements FSRS-6 (`ts-fsrs 5.2.3` + `5.3.1` PR #315, 18/18 tests passing, MIT `FSRS-LICENSE.txt`), while `plugins/flashcards/src/store.cjs:51` stores an isolated `flashcards.json` (`retention: 0.9`, no daily review cap).
  - `src/server/plugin-host.ts:385-445` grants plugins read-only `ctx.learning` access; Plugin API v1 has no cross-session mastery write or KG deletion reconciliation hook.
  - Banned Approach #2 forbids parallel duplicate mastery stores; Banned Approach #3 forbids big-bang rewrites.
- **Chosen Option:**
  - Extract the pure FSRS-6 math into `src/core/fsrs6.ts` (preserving exact fixture parity with `plugins/flashcards/tests/scheduler.test.cjs`), and build a **single-writer core Mastery Service** (`src/core/mastery.ts`, `src/store/mastery.ts`, `src/server/mastery-service.ts`) persisting to `data/mastery/events.jsonl` + atomic `data/mastery/state.json` via `writeFileAtomicSync`.
  - All mastery mutations (Teach checks, Practice `conclude`, Synthesis confirmation via `masteryService.recordReview` at `app/api/missions/[chatId]/route.ts:233`, KG deletion reconciliation via `src/server/graph.ts`, `chats.ts`, `source-deletion.ts`, and `plugins/flashcards` reviews via runtime-injected `ctx.learning.mastery` at `src/server/plugins.ts:49`) flow through this single writer (`src/server/chat-handler.ts:1239-1245` reconciles Teach/Practice turns across all modes).
  - Provide a one-way idempotent migration from legacy `core-plugin-data/flashcards/flashcards.json`.
- **Rejected Alternatives:**
  1. *Plugin-owned single-writer inside `plugins/flashcards`:* Rejected because plugins are optional and disabled by default (`docs/architecture.md:208`), so disabling the Flashcards plugin would break core Teach/Practice mastery tracking and KG deletion reconciliation.
  2. *Keep `plugins/flashcards` completely disconnected alongside a new core mastery store:* Rejected because it violates Banned Approach #2 (parallel duplicate mastery stores) and recreates overdue backlog split-brain.
- **Consequences:**
  - Single source of truth for `D/S/R`, `85%–88%` retention, `10–20`/day review cap, missed-week catch-up, and 5-min low-energy floor across every learning mode.
  - Requires keeping `plugins/flashcards/tests/scheduler.test.cjs` green and adding a thin host mastery bridge for `plugins/flashcards/src/backend.cjs`.
- **Trigger to Revisit:** If LearnHarness upstream introduces a first-class core mastery ledger in `src/core/` with incompatible JSONL format version `> 1`, or if single-file atomic snapshot size exceeds `20 MB` (`> 65,000` concepts, requiring SQLite/indexed store).
