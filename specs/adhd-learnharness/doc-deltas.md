# Root & Documentation Deltas (`doc-deltas.md` — `[VERIFIED]`)

> **Status:** `[VERIFIED]` — Deltas 1–4 applied and verified on branch `adhd-learning` (`01ef474e` + P2 closure `delulu/p2-closure`).

---

## Delta 1 — Root `.gitignore` (`REQ-024`, Slice `T12` — `[VERIFIED]`)

- **Target:** `.gitignore` (append after line `31`, preserving lines `1–31` verbatim).
- **Exact Addition:**
  ```gitignore
  # Local agent skills, session handoffs & reference research report (never commit)
  .agents/
  __report/
  HANDOFF.md
  ```
- **Explicit Omission:** Do **not** add `__reports/` (confirmed absent on disk; human-approved omission in `ADR-005`).
- **Verification:** `git check-ignore -v .agents/ __report/ HANDOFF.md` exits `0`; `git status --short` no longer shows `?? .agents/`, `?? __report/`, or `?? HANDOFF.md`.

---

## Delta 2 — Root `AGENTS.md` (`REQ-024`, Slice `T12` — `[VERIFIED]`)

- **Status:** `[VERIFIED]` — Applied below `# No guessing` and synced to `[VERIFIED]` post-merge (`01ef474e`), plus `# Session Start: Read HANDOFF.md First` added above `# No guessing` in `delulu/p2-closure` (zero `folio`/`agy-opt` mention), preserving `<!-- BEGIN:nextjs-agent-rules --> ... <!-- END:nextjs-agent-rules -->` and `# No guessing` byte-for-byte.

- **Target:** `AGENTS.md` (append below `# No guessing`, preserving `<!-- BEGIN:nextjs-agent-rules --> ... <!-- END:nextjs-agent-rules -->` and `# No guessing` byte-for-byte).
- **Exact Addition (Contract Pointer & Falsifiable Invariants):**
  ```markdown
  # ADHD Learning Harness Architecture (SDD Contract — `[PROPOSED]`, `T1–T11` Planned)

  Canonical blueprint: `specs/adhd-learnharness/` (`SPEC.md`, `PLAN.md`, `TASKS.md`, `STRICT-VERDICTS.md`, `doc-deltas.md`, `decisions/ADR-001-*.md`..`ADR-005-*.md`).

  - **Non-LLM Policy Core (planned: `T1–T3`):** Hint rungs (`H0–H7`), `<=125w` ceiling, split layout, and answer-leak checks execute in `src/core/supervisor/` + `src/server/supervisor-gate.ts` (buffer-then-release across Pi, Claude Code, ChatGPT, and Antigravity ACP) — never prompt-only.
  - **Single-Writer Mastery Ledger (planned: `T4–T6`):** `src/server/mastery-service.ts` (`data/mastery/`) is the sole FSRS-6 writer (`0.85–0.88` retention, `10–20`/day review cap, `1–2`/day new cap) reconciling Teach, Practice, Synthesis, KG deletions, and Flashcards.
  - **Decoupled Tangent Parking Lot (planned: `T9`):** Parked tangents live in `data/parking-lot/items.json` and are never auto-injected into `toLlmMessages` or `sideConversationEntries`.
  - **Hardened Java/DSA Execution (planned: `T11`):** `src/server/java-runner.ts` allows only allowlisted `javac`/`javap`/`java` with scrubbed `env`, `-Xmx256m`, `<=15s` timeout, `64 KiB` output cap, disposable `mkdtemp`, and automatic `bwrap`/`unshare --net` isolation (with visible banner if degraded).
  - **Import Law & Test Non-Weakening:** Respect `eslint.config.mjs` layer zones; never skip, mock out, or weaken existing regression tests.
  ```
- **Verification:** Verify `grep -q "BEGIN:nextjs-agent-rules" AGENTS.md && grep -q "END:nextjs-agent-rules" AGENTS.md && grep -q "# No guessing" AGENTS.md && grep -q "specs/adhd-learnharness/" AGENTS.md` exits `0`.

---

## Delta 3 — `docs/architecture.md` (Post-Implementation Sync — `[VERIFIED]`)

- **Target:** `docs/architecture.md` (`Data` table at `L172-L182` and `Conversations and turns` at `L21-L55`).
- **Applied Updates (verified on `adhd-learning` @ `01ef474e` + P2 closure `delulu/p2-closure`):**
  1. Documented `data/supervisor/<chatId>.json`, `data/mastery/{events.jsonl,state.json}`, `data/missions/<chatId>.json`, and `data/parking-lot/items.json` in the persistence table (`docs/architecture.md`).
  2. Documented the `runPiTurn` buffer-then-release Policy Gate seam (`src/server/supervisor-gate.ts`, `src/server/pi/ui-stream.ts` including symmetric `message_start` filtering with deferred start slot framing), shared `adhdMode` pre-dispatch guards across `chat-handler.ts` and learner steers (`src/server/adhd-pre-dispatch.ts`, `app/api/chats/[id]/steer/route.ts`, `src/server/jobs.ts`), and Teach/Practice/Synthesis/KG-deletion/Flashcards mastery reconciliation (`src/server/mastery-service.ts`).
  3. Documented the hardened allowlisted Java/DSA verification service (`src/server/java-runner.ts` with `javac -proc:none`, strict remaining Step-2 timeout budget, default-only isolation probe memoization, and JLS §3.3 lexical harness collision scanning in `src/core/anti-crutch.ts`) and isolation tiers (`bwrap_net_fs` minimal RO binds -> `unshare_net` -> `process_hardened_only` + mandatory warning notice).
  4. Documented the optional host-injected writable single-writer `ctx.learning.mastery` bridge alongside read-only core session/graph access across `docs/architecture.md`, `docs/plugin-architecture.md`, `docs/plugin-authoring.md`, and regenerated `docs/plugin-api/plugins.md`.

---

## Delta 4 — ADHD Prompt Overrides (`src/agent/prompts/adhd/`, Slice `T10` — `[VERIFIED]`)

- **Target:** Opt-in additive ADHD prompt profile segments (`src/agent/prompts/adhd/10-voice-ergonomics.md`, `src/agent/prompts/adhd/20-java-opener.md`) composed only when `adhdMode === true` (`src/agent/prompt-segments.ts:104-130`, `src/agent/teacher-agent.ts`), leaving upstream default prompts and `tests/prompt-overrides.test.ts` 100% intact when `adhdMode === false`.
- **Resolves `BF-02` & `BF-06`:** Replaces `"he receives documents, not chat messages"` and `"A failed attempt is never a reason to reveal..."` with ADHD voice/ergonomic guidance when ADHD mode is enabled, while deterministic enforcement remains in `src/core/supervisor/`.
