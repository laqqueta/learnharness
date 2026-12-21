<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Session Start: Read HANDOFF.md First

On every session start or resume, read `HANDOFF.md` (if present in the repo root) before any other file, search, or edit, then verify its claims directly against current git state, source files, and tests.

# No guessing

All design authority belongs to the human. **Never guess a design or implementation decision.** If anything is ambiguous — naming, behavior, data shapes, UX, defaults, scope boundaries, prompt wording — STOP and ask with the ask-user-question tool before proceeding. If you are "a little unsure," you are unsure: ask. A wrong guess is far more expensive than a question. Ask early, ask specific, one question per call.

Concretely: first investigate and plan rigorously (asking the user design questions along the way), get the plan approved by the user, and only then implement. Implementation should be mechanical execution of an approved plan — not interpretation.

# ADHD Learning Harness Architecture (SDD Contract — `[VERIFIED]`, `T1–T12` Implemented on `adhd-learning`)

Canonical blueprint: `specs/adhd-learnharness/` (`SPEC.md`, `PLAN.md`, `TASKS.md`, `STRICT-VERDICTS.md`, `doc-deltas.md`, `decisions/ADR-001-*.md`..`ADR-005-*.md`).

- **Non-LLM Policy Core (`T1–T3`, `[VERIFIED]`):** Opt-in via `adhdMode === true`; hint rungs (`H0–H7`), `<=125w` ceiling, split layout, and answer-leak checks execute in `src/core/supervisor/` + `src/server/supervisor-gate.ts` + `src/server/pi/ui-stream.ts` (buffer-then-release with symmetric `message_start` filtering and deferred start slot framing across Pi, Claude Code, ChatGPT, and Antigravity ACP; `data/supervisor/<chatId>.json`) — never prompt-only.
- **Single-Writer Mastery Ledger (`T4–T6`, `[VERIFIED]`):** `src/server/mastery-service.ts` (`data/mastery/{events.jsonl,state.json}`) is the sole FSRS-6 writer (`0.87` default retention, `0.85–0.88` sustainable zone, `15`/day review cap, `2`/day new cap, catch-up & 5-min floor) reconciling Teach, Practice, Synthesis, KG deletions, and Flashcards (including `dayStartHour`/`retention` read parity via `effectiveSettings` in `plugins/flashcards/src/backend.cjs`).
- **Mission Clock & Screen-Off Synthesis (`T7–T8`, `[VERIFIED]`):** Server-anchored 15/20-min timer (`data/missions/<chatId>.json`, `extendMissionDuration`) and blank-slate synthesis gate (`409` pre-dispatch block on chat text and learner steers while `synthesis_locked` via `src/server/adhd-pre-dispatch.ts`, Parakeet STT + text fallback, KG proposition diff -> `masteryService.recordReview`).
- **Decoupled Tangent Parking Lot & ADHD Ergonomics (`T9–T10`, `[VERIFIED]`):** Parked tangents live in `data/parking-lot/items.json` (right-panel tab) and are never auto-injected into `toLlmMessages` or `sideConversationEntries`; cue tokens, earned-proof checkpoints, autonomy confirmation, and opt-in `src/agent/prompts/adhd/` segments require `adhdMode === true`.
- **Hardened Java/DSA Execution (`T11`, `[VERIFIED]`):** `src/server/java-runner.ts` allows only allowlisted `javac -proc:none`/`javap`/`java` with scrubbed `env`, `-Xmx256m`, strict `<=15s` remaining timeout + `-pgid` `SIGKILL`, `64 KiB` UTF-8-safe output cap, `0700` disposable `mkdtemp`, and default-memoized automatic `bwrap` minimal RO binds / `unshare --net` isolation (with mandatory visible `isolationNotice` if degraded to `process_hardened_only`), paired with `src/core/anti-crutch.ts` JLS §3.3 lexical harness collision scanning and `src/server/adhd-pre-dispatch.ts` pre-dispatch traceback gating on chat text and learner steers.
- **Import Law & Test Non-Weakening:** Respect `eslint.config.mjs` layer zones; never skip, mock out, or weaken existing regression tests.
