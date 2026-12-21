# ADR-002: Buffer-Then-Release Policy Gate Across All Providers

- **Status:** `[VERIFIED]` (Implemented & verified on `adhd-learning` @ `fc0cdcb9` + P2 #5 `message_start` filtering & deferred slot framing in `delulu/p2-closure`, gated on `adhdMode === true`)
- **Context & Constraints:**
  - Prompt-only tutoring leaks answers in `33.3%` of sessions (`EV-03`, Skillpack ref 57) and emits verbose `>240w` walls of text.
  - `src/agent/app-agent.ts:9-13` routes Pi, Claude Code CLI (`src/agent/claude-code/stream.ts:244`), and ChatGPT (`src/agent/chatgpt-bridge.ts`) through Pi `Agent` + `streamFn`, whereas Antigravity ACP bypasses `streamFn` via `createAcpFrontendAgent` (`src/agent/antigravity/acp-agent.ts:911-940`) and emits `message_update`/`message_end` directly.
  - `src/server/pi/ui-stream.ts:130-310` is the single shared event funnel above **all** providers before SSE fan-out and `onFinish` persistence.
  - `src/server/plugin-host.ts:385-445` provides no assistant-stream interception hook (hard blocker against plugin-only Module 1).
- **Chosen Option:**
  - Place the **Non-LLM Policy Core** (`src/core/supervisor/fsm.ts`, `src/core/supervisor/policy-gate.ts`) in pure core, persisted per chat in `data/supervisor/<chatId>.json` (surviving context compaction).
  - Place the **Buffer-Then-Release Gate** (`src/server/supervisor-gate.ts`) at the `runPiTurn` / `chat-handler.ts` boundary so it uniformly governs **all** providers:
    1. Stream `thinking` blocks live to SSE for low perceived latency.
    2. Filter both `message_start` and `message_update` symmetrically through `supervisorGate.filterUpdateMessage` so unbuffered learner-facing `text` never leaks on `message_start` or `message_update`, forwarding only visible non-prose blocks (with a single deferred filtered `message_start` emitted before subsequent visible `message_update` frames so downstream UI slot tracking stays single-card) until `message_end`.
    3. Run deterministic checks (`<=125w` prose, `<=1` question, split layout, anti-sycophancy, code/token leak scan against committed `modelSolution`).
    4. On failure #1, execute 1 automatic revision prompt (Supervisor Principle 4, `EV-04`).
    5. On failure #2 (or CLI refusal such as Claude Code Issue #474), apply deterministic redaction/sentence-boundary truncation + telemetry and release. For `isToolUseMessage` turns containing violating prose alongside `toolCall` blocks (`src/server/pi/ui-stream.ts:321-340`), prose is deterministically redacted in place (`fallbackApplied: true, revisionAttempted: false`) so tool execution proceeds without stalling.
- **Rejected Alternatives:**
  1. *Stream-through + post-hoc rewrite banner:* Rejected because momentary on-screen leaks cannot be "unseen" by the learner (`src/agent/prompts/practice/10-doctrine.md:87`: `"revealed information cannot be unrevealed"`).
  2. *Hybrid by provider (buffer Pi/Claude, stream-through Antigravity ACP):* Rejected because switching providers would silently weaken leakage guarantees and fragment test contracts.
- **Consequences:**
  - Adds ~1–4s wait before first visible prose token (mitigated by live `thinking` stream) and at most 1 extra model RTT on violation.
  - **Honest Floor:** Deterministic checks guarantee length/structure/exact-token/AST withholding, **not** 100% detection of subtle semantic paraphrases without a separate verifier/judge (documented in `STRICT-VERDICTS.md`).
- **Trigger to Revisit:** If median time-to-first-prose exceeds `8 s` on local sessions (warranting streaming after a safe non-spoiler prefix) or if an upstream Pi SDK version adds a unified `beforeEmitMessage` hook covering ACP.
