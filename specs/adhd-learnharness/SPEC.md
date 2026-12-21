# SPEC — ADHD-Optimized LearnHarness (`[VERIFIED]`)

> **Status:** `[VERIFIED]` — Implemented and verified on branch `adhd-learning` (base `0f4252e2`, feature `3bdf3e1c`, local `--no-ff` merge `565888d5`, P1-fix `fc0cdcb9`, P2 #7 `8b2338f2`, docs/metadata `01ef474e`, and P2 closure `delulu/p2-closure`; `T1`–`T12` + all 6/6 P2 items verified, `0 P0 / 0 P1 / 0 P2`).
> **Intake Mode:** `BROWNFIELD/AUDIT` on branch `adhd-learning` (LearnHarness `0.9.3`, Next.js `^16.4.6`, React `^19.2.8`, Electron `^44.9.3`, Node/TypeScript `^5.6.0`, OpenJDK `25.0.2`).
> **Audience of One:** Personal learning platform for **Core Java / JVM internals**, **DSA**, and **backend systems engineering**.

---

## 1. Evidence Foundation & Citation Integrity Baseline

Local report requirements trace to verbatim lines in [2026-Q4-agentic-learning.md](../../__report/2026-Q4-agentic-learning.md) (**392 lines**) and [image1.png](../../__report/assets/2026-Q4-agentic-learning-/images/image1.png)–[image6.png](../../__report/assets/2026-Q4-agentic-learning-/images/image6.png) (`§1.1`), separated cleanly from user-kept external report evidence (`§1.2`), user-supplied smoke-tested ergonomics (`§1.3`), and flagged local-report citation discrepancies (`§1.4`).

### 1.1 Verified Report Mechanisms

| ID | Mechanism / Metric | Report Source (Verbatim) |
| :--- | :--- | :--- |
| `EV-01` | Unguarded AI crutch penalty: `-17%` relative math exam drop (Bastani et al. 2025, PNAS); `-17 pp` developer comprehension (`50%` vs `67%`, `d = 0.738`, `p = 0.010`, Shen & Tamkin 2026, N = 52 Python Trio); exploratory subgroups (`n = 2–7`): `24%` Iterative AI Debugging, `35%` Progressive AI Reliance, `39%` AI Delegation vs `65%` Conceptual Inquiry, `68%` Hybrid Code-Explanation, `86%` Generation-Then-Comprehension | `2026-Q4-agentic-learning.md:3,63,65`, `image4.png`, refs 3–4, 84–92 |
| `EV-02` | Ungrounded learning-mode reversal: Gemini Guided Learning `+13.2`/`+14.4 pp` on worksheets, `-13.0`/`-16.5 pp` on immediate unaided post-tests (`g = -0.56`/`-1.01`) due to verbose banter and missing prerequisites | `2026-Q4-agentic-learning.md:67`, `image4.png`, Lyu, Chung & Zhang (Dec 2026, `arXiv:2612.22620`), refs 25, 93–94 |
| `EV-03` | Prompt-only answer leakage: Jane Street 793w `socratic-tutor` cut leakage from `100.0%` (baseline, 330w) and `79.2%` (21w prompt, 241w) to **`33.3%` (8/24; 6/8 on Turn 1)**, 1-question turns `58.0%`, avg length **`125 w/msg`** (24 synthetic 8-turn sessions/pair) | `2026-Q4-agentic-learning.md:79,159`, `image3.png`, Skillpack (Stan Girard, Nov 2026), ref 57 |
| `EV-04` | Non-LLM Supervisor Architecture: non-LLM Policy Core computes 8-rung typed hint ceiling (`H0` acknowledgment -> `H7` full solution) from trusted learner state only (never raw chat text); deterministic code-reveal detectors ahead of LLM judges; single auditable state writer; revise over-helpful drafts rather than harsh refusal (**Supervisor Principle 4**) | `2026-Q4-agentic-learning.md:83,128,161`, `arXiv:2608.12292` (Aug 2026), ref 18 |
| `EV-05` | Expertise Reversal Effect & Desirable Difficulties: high-assistance worked examples help novices (`d = 0.505`) and hurt higher-prior-knowledge learners (`d = -0.428`), asymmetric toward novice support (Tetzlaff et al. 2025); active learning `+0.46 SD` test score vs `-0.56 SD` feeling of learning (Deslauriers et al. 2019) | `2026-Q4-agentic-learning.md:77,128,161`, refs 68, 112–119 |
| `EV-06` | Sycophancy & diagnostic blind spots: Bo et al. (CHI 2026 *Invisible Saboteurs*), MIST (2026), Yasir et al. (BEA 2026, `arXiv:2605.16207`, 10,836 proof-step pairs -> gatekeeping + coddling), T. W. Li et al. (2025, 80% missed factual errors) | `2026-Q4-agentic-learning.md:85,136`, refs 98, 120–126 |
| `EV-07` | Adult ADHD initiation, delay discounting, DMN, avoidance: Barkley performance disorder; Jackson & MacKillop (2016, N = 3,913, delay discounting `d = 0.43`); Walkington (2013/2017, interest personalization odds `1.52`); Zhu et al. (ASSETS 2026, 25.2s unexplained infographic gaze); `PMC12694843` (WM `β = 0.34`/shifting `β = 0.38` -> 37%–42% emotional dysregulation); `arXiv:2610.12629` (68.9% digital avoidance) | `2026-Q4-agentic-learning.md:89–99,116`, refs 11–12, 14, 143–151, 156–157 |
| `EV-08` | Whole-concept synthesis vs micro-chunk recall at 2 days: unmedicated ADHD total recall matches controls (`M = 0.65` vs `0.70`, `p = 0.095`), **whole-text recall beat section recall at 2 days**, ADHD recall less organized -> start micro, close with 3-min screen-off whole-concept recap against visual map/KG | `2026-Q4-agentic-learning.md:105,173`, Stern & Halamish (2023, `PMC10715433`), ref 13 |
| `EV-09` | ADHD attention ergonomics & HCI: Tazike et al. (CHI '27 under review, N = 94, ref 165) split acknowledgement vs actionable steps + user formatting control; Han, Xing & Zhou (PLOS ONE June 2026, ref 163) default LLM readability `FKGL > 12`, `SMOG > 12` (GPT-5 `25.4`); Tariq (July 2026 Tampere thesis, N = 8, ref 154) fake-warmth distrust + **Tangent Parking Lot**; Deshmukh (ref 153) Initiation–Direction Tension / controllable autonomy | `2026-Q4-agentic-learning.md:108–136,158–163`, `image6.png`, refs 16, 153–154, 163–165 |
| `EV-10` | FSRS-6 Retention & Anti-Burnout Envelope: $R(t,S) = (1 + \mathrm{factor}\cdot t/S)^{-w_{20}}$, $\mathrm{factor} = 0.9^{-1/w_{20}} - 1$. Relative to `90%` (`1.00x`): `95%` -> `2.17x–2.37x` (`2.37x` at `w20=0.2`), `97%` -> `3.73x–4.22x`, **`85%–88%`** -> **`0.55x–0.81x`** (`0.55x`–`0.77x` at `w20=0.2`). Daily cap `10–20` reviews, `1–2` new/day, 9–18w atomic prompts, missed-week graceful recovery, 5-min low-functioning floor, 3-week planned micro-novelty | `2026-Q4-agentic-learning.md:173,176–193`, `image1.png`, `image5.png`, refs 20, 64, 169–171, 179, 182–184 |
| `EV-11` | Voice dictation vs pedagogy: Yang et al. (Sept 2026, `arXiv:2609.23958`, ref 21) voice vs text mastery delta `-0.01/11` (`p = 0.98`) while nearly doubling interaction density -> pair local STT dictation with structured retrieval | `2026-Q4-agentic-learning.md:70,118,171`, ref 21 |

### 1.2 User-Kept External Report Evidence (`EX-01`, `EX-02`)

These mechanisms originate from a separate user report (not stored as a file inside this repository or `__report/2026-Q4-agentic-learning.md`) and represent the exact evidence points retained verbatim by the user. *Honest provenance:* grounded against the user-provided external report excerpt without claiming independent on-disk verification of the original external PDF or URL.

- **`EX-01` — Cai & Mizuno (2026)** (*Dynamic neurocognitive models of ADHD*, user-kept external report excerpt):
  - *Explicit cues vs. implicit tracking:* Proactive slowing matches peers with **explicit cues** (`[TRAP CHECK]`), but breaks down when caution must be inferred implicitly from trial history -> `REQ-001` (`H1`), `REQ-018`.
  - *Delay discounting & reward anticipation:* Distant goals fail to suppress DMN intrusion; short micro-missions with immediate, concrete payoff sustain engagement (complements local `EV-07` Jackson & MacKillop 2016, `d = 0.43`) -> `REQ-012`.
  - *Blunted error salience:* Subtle Socratic hints after commission errors fail to register cleanly; requires an unmistakable 1-line verdict + exact broken-token pinpoint -> `REQ-001` (`H2`), `REQ-003`, `REQ-018`.
  - *Volatile vs. rigid state dynamics:* High IIRV requires noisy-slip tolerance (`slip` vs `gap`, `REQ-002`); state rigidity requires frictionless entry and clean session exit (`REQ-012`, `REQ-013`, `REQ-017`).
- **`EX-02` — Levy & Stukalin (2024)** (*ADHD academic performance mediation*, user-kept external report excerpt):
  - *Mediation chain:* `ADHD -> lower achievement self-efficacy (d = 0.54) -> negative attitude (perceived utility / "can I handle this?") -> lower performance` (anxiety did not mediate grades).
  - *Design implication (Earned-Proof Checkpoint Contract):* Relentless adversarial probing ("existential crisis" style) works to expose shallow habits **only when paired with earned-proof checkpoints** carrying two explicit fields and zero fake praise (`REQ-003`, `REQ-017`, `REQ-018`):
    - `provenCapability`: plain factual statement of what the learner just proved.
    - `realCodePayoff`: concrete place where that capability pays off in real Java/JVM/DSA/systems code.
    - `noFakePraise`: rejects hollow warmth/flattery (`"Great job!"`, `"You're so smart!"`, `"Awesome job!"`).

### 1.3 User-Supplied Smoke-Tested Baseline Ergonomics (Preserved Explicitly)

These heuristics are user-verified baseline requirements (not attributed to `__report/2026-Q4-agentic-learning.md`):
- `UE-01`: Stability-vs-availability framing & operating-envelope framing.
- `UE-02`: Zero-prep `<=10`-line deceptive opener (code snippet with subtle 1-token Java/DSA trap).
- `UE-03`: Max 4–5 line anti-skim chunks + bold load-bearing rule.
- `UE-04`: Inline plain-language jargon gloss on first use (*method descriptor*, *reified*, *invariant*).
- `UE-05`: `[TRAP CHECK]` brake cue + exact broken-token pinpoint.
- `UE-06`: Burst stress-testing (fast-forward without baby steps during high-clarity bursts).
- `UE-07`: 1-line anti-spiral verdict + worked-example fading & floundering escape valves.
- `UE-08`: Earned-proof checkpoints (`EX-02`): 2-part checkpoint (`provenCapability` + `realCodePayoff` in real Java/JVM/DSA/systems code) with zero fake praise (`noFakePraise`) before advancing after adversarial probing.

### 1.4 Report Citation Discrepancies (`__report/2026-Q4-agentic-learning.md` Audit Record)

1. `33.3%` prompt leakage is **Skillpack (ref 57)**, not `arXiv:2608.12292` (which is the **Supervisor Architecture**, ref 18).
2. `24%` / `65%` / `86%` (`Generation-Then-Comprehension`) are strictly **Shen & Tamkin (2026, ref 4)**; **Yasir et al. (BEA 2026, ref 124)** is proof-step gatekeeping/coddling.
3. **Stern & Halamish (2023, ref 13)** is 2-day whole-text vs section recall; **Lyu et al. (2026, ref 25)** is immediate unaided post-test reversal.
4. **Tazike et al. (ref 165)** is split layout; **`125w/turn`** is **Skillpack (ref 57)** + Han et al. readability (ref 163).
5. Report **Ref 188** (`L388`) is `[unknown_url](http://docs.google.com/unknown_url)` — broken source link (underlying FSRS-6 equation in `image5.png` is algebraically verified).

---

## 2. Baseline Forensic Findings (`BROWNFIELD/AUDIT`)

Verified directly against LearnHarness `0.9.3` source files before proposing changes:

| ID | Lens | Severity | Observed Fact (`path:line`) | Impact on ADHD Target |
| :--- | :--- | :--- | :--- | :--- |
| `BF-01` | Code/Security | **P0** | [plugins/coding-questions/src/runner.ts:68-76,174](../../plugins/coding-questions/src/runner.ts#L68-L76) spawns `tests.program` verbatim from LLM tool payload with inherited `process.env` (API keys/secrets), zero memory cap, zero network/FS isolation. | Unsafe for Java/DSA runtime execution; prompt-injected or hallucinated tool calls can execute arbitrary binaries or exfiltrate env secrets. |
| `BF-02` | Code/Arch | **P0** | [src/agent/tools/practice.ts:12-13](../../src/agent/tools/practice.ts#L12-L13) and [src/agent/prompts/practice/10-doctrine.md:87,112](../../src/agent/prompts/practice/10-doctrine.md#L87) put the entire hint ladder in prompt prose and explicitly forbid revealing corrections after failed attempts (`"A failed attempt is never a reason to reveal..."`). | Guarantees strict-Socratic frustration quitting and violates Banned Approach #1. |
| `BF-03` | Code/Arch | **P0** | [src/server/plugin-host.ts:385-445](../../src/server/plugin-host.ts#L385-L445) exposes additive instructions/tools/questions/problems and read-only `ctx.learning`, with zero stream/output-gating or graph/mastery write hooks. [src/agent/app-agent.ts:9-13](../../src/agent/app-agent.ts#L9-L13) routes Antigravity ACP around `streamFn` via `createAcpFrontendAgent`. | Proves Supervisor Policy Gate cannot live in Plugin API v1 or `streamFn` alone; must hook `ui-stream.ts` + `app-agent.ts` boundary. |
| `BF-04` | Code/Arch | **P1** | [src/server/chat-handler.ts:1032-1041](../../src/server/chat-handler.ts#L1032-L1041) blocks Practice sessions from writing to the graph (`record.kind !== "practice"`). [plugins/flashcards/src/store.cjs:51](../../plugins/flashcards/src/store.cjs#L51) defaults FSRS-6 `retention: 0.9` with no daily total review cap ([plugins/flashcards/src/backend.cjs:496-540](../../plugins/flashcards/src/backend.cjs#L496-L540)) and only lazy `archived: !live.has(p.id)` on KG node deletion ([backend.cjs:120,129](../../plugins/flashcards/src/backend.cjs#L120)). | Split-brain between Teach KG exposure, Practice outcomes, and Flashcards FSRS-6; unlimited overdue review backlog causes Anki death spiral. |
| `BF-05` | Code/Arch | **P1** | [src/server/side-chat.ts:1-4](../../src/server/side-chat.ts#L1-L4) and [src/server/chat-handler.ts:843-853](../../src/server/chat-handler.ts#L843-L853) automatically inject side-thread exchanges back into main teacher context (`sideConversationEntries`). | Existing side-chats cannot serve as a Tangent Parking Lot without polluting active working-memory context. |
| `BF-06` | Doc/Prompt Drift | **P1** | [src/agent/prompts/shared/40-formatting.md:1-3](../../src/agent/prompts/shared/40-formatting.md#L1-L3) directs `"he receives documents, not chat messages"` — directly contradicting ADHD `<=125w` concise split-layout turns. | Encourages Grade 12+ walls of text unless overridden by Policy Core + ADHD prompt profile. |
| `BF-07` | Baseline Build | **P1** | `npm run typecheck` fails pre-existing with exit code `2` (4 TS errors in [plugins/drawing-pad/src/main.ts:57,270,273](../../plugins/drawing-pad/src/main.ts#L57) and [plugins/drawing-pad/tests/frontend.test.ts:174](../../plugins/drawing-pad/tests/frontend.test.ts#L174)). | Frozen out-of-scope baseline defect; must be disclosed in every verification report (never masked or deleted). |
| `BF-08` | Test-Trust | **P1** | [plugins/flashcards/tests/scheduler.test.cjs:1-80](../../plugins/flashcards/tests/scheduler.test.cjs#L1-L80) passes 18/18 pure FSRS-6 math fixtures (high trust), and [plugins/coding-questions/tests/runner.test.ts:1-100](../../plugins/coding-questions/tests/runner.test.ts#L1-L100) tests real process-group cleanup (high trust), **but** has zero tests for env scrubbing, secret isolation, binary allowlisting, or memory limits. | New security/policy slices must add real negative/boundary tests rather than mocks. |

---

## 3. Requirements & 1:1 Traceability Matrix (`REQ-001` .. `REQ-024`)

### 3.1 Learner Failure Modes (FM-1 .. FM-6)
- **FM-1:** Low activation / state rigidity ("procrastiworking") -> zero-prep entry, 15–20 min micro-missions.
- **FM-2:** Short attention span / fast skimming -> miss 1-token details (`static`, ref vs runtime type, casts, loop bounds).
- **FM-3:** Thinking bursts & sideways rabbit holes -> fast-forward bursts without baby steps; park 40-min tangents.
- **FM-4:** Second-guessing spirals -> collapse under prolonged Socratic hinting; 1-line verdict + exact broken-token pinpoint + worked-example escape valve.
- **FM-5:** Vocabulary / jargon stalls -> plain-code translation on first use (*method descriptor*, *reified*, *invariant*).
- **FM-6:** Inconsistency & overdue guilt walls -> slip tolerance (variable-attention 1-off errors), FSRS-6 `85%–88%` retention, `10–20`/day hard cap, missed-week catch-up, 5-min floor.

### 3.2 Requirements Table (EARS Format)

| REQ ID | Pri | FM | Evidence | Module | Requirement (EARS) | Acceptance Check |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `REQ-001` | P0 | FM-4 | `EV-04`, `EV-05`, `EX-01`, `UE-07` | M1 | When a learner submits a Teach or Practice turn, the Non-LLM Policy Core shall compute the allowed hint rung `H0`–`H7` deterministically from persisted learner state (never raw chat prose), enforcing explicit brake cues (`H1`), unmistakable broken-token error salience (`H2`), consecutive-miss escalation, and unlocking a worked-example escape valve (`H5`) immediately upon explicit `"example"` trigger or `>=2` consecutive misses on an unfamiliar concept. | `T1` unit/FSM matrix test (exit `0`) |
| `REQ-002` | P0 | FM-3, FM-6 | `EV-04`, `EV-05`, `EX-01`, `UE-06` | M1 | When a learner exhibits `>=2` consecutive clean first-try passes (burst streak), the Policy Core shall fast-forward scaffolding (`H0` challenge mode, skip baby steps); when a learner with established stability (`S >= 7d` or prior clean passes on the concept) makes a single isolated miss with high lexical proximity or self-correction, the Policy Core shall classify it as a **slip** (no full stability reset, pinpoint broken token) versus a **gap** on a 2nd consecutive miss. | `T1` slip-vs-gap & burst-streak tests (exit `0`) |
| `REQ-003` | P0 | FM-2, FM-4 | `EV-03`, `EV-09`, `EX-01`, `EX-02`, `UE-03` | M1 | Before learner-facing assistant prose reaches the SSE wire on any turn, the Post-Output Policy Gate shall verify word count `<= 125` words (excluding fenced code blocks `<= 10` lines), strictly `<= 1` question mark / actionable prompt per turn, and visual block separation (optional 1-line neutral verdict/acknowledgement separated by a blank line from the single action/question), banning hollow flattery openers (`"Great try!"`, `"Great job!"`, `"You're so smart!"`, `"Close!"`, `"Awesome!"`). | `T2` policy-gate unit + negative fixtures (exit `0`) |
| `REQ-004` | P0 | FM-2, FM-4 | `EV-03`, `EV-04` | M1 | When an active problem or question holds a committed `modelSolution` or locked answer target and current rung `< H6`, the Policy Gate shall execute deterministic answer-leak detectors (normalized token/code-AST/identifier/exact-literal match against `modelSolution`, plus Turn-1 spoiler outline check) before emitting prose; on violation it shall issue at most 1 automatic revision prompt (Supervisor Principle 4) and apply deterministic redaction/truncation + violation telemetry if the 2nd draft still violates. | `T2` leak-detector + 1-retry revision test (exit `0`) |
| `REQ-005` | P0 | FM-2, FM-4 | `EV-04` | M1 | Across **all** providers (in-process Pi, Claude Code CLI, ChatGPT bridge, and Antigravity ACP), the turn orchestrator (`ui-stream.ts` + `app-agent.ts`) shall stream `thinking` live while buffering learner-facing `text` until `message_end` policy validation passes, so no unvalidated prose is streamed to the browser. | `T3` multi-provider buffer-then-release test (exit `0`) |
| `REQ-006` | P0 | FM-6 | `EV-10`, `BF-04` | M2 | The server shall maintain a single-writer core Mastery Ledger (`data/mastery/ledger.jsonl` + derived snapshot via `writeFileAtomicSync`) keyed by canonical concept ID (`graphNodeId` for KG-backed propositions or `local:<uuid>` for standalone cues), reusing the pure FSRS-6 math engine (`ts-fsrs` 21-weight algorithm from `plugins/flashcards/src/scheduler.cjs`) without duplicate mastery stores. | `T4` single-writer ledger & FSRS-6 parity test (exit `0`) |
| `REQ-007` | P0 | FM-6 | `EV-01`, `EV-10`, `BF-04` | M2 | When a Teach check, Practice `conclude`, Synthesis recap, or Flashcards review settles, the Mastery Service shall append an idempotent `MasteryEvent` (`requestId`-deduped) updating per-concept `D/S/R`, last outcome (`clean`/`slip`/`hinted`/`gap`), and provenance; Practice sessions shall reconcile mastery outcomes and optionally opt-in to extracting newly discovered cross-topic chains without breaking existing Teach extraction tests. | `T5` Teach+Practice+Flashcards reconciliation test (exit `0`) |
| `REQ-008` | P0 | FM-6 | `BF-04` | M2 | When `deleteChatTraces` or `deleteSourcesTraces` removes KG nodes (`src/core/graph-deletion.ts`), the Mastery Service shall deterministically reconcile affected mastery records in the same server operation (marking `graphStatus: "detached"` while preserving FSRS-6 review history instead of corrupting queues or silently failing tickets), and shall provide a one-way idempotent migration from legacy `core-plugin-data/flashcards/flashcards.json`. | `T5` deletion-reconciliation & migration test (exit `0`) |
| `REQ-009` | P0 | FM-6 | `EV-10` | M2 | The Mastery Scheduler shall default FSRS-6 desired retention to **`0.87`** (clamped to the ADHD warning guardrail `0.85–0.88` with explicit burnout-cliff multiplier warning if raised `>= 0.93`), enforce a hard global daily review cap configurable within **`10–20`** cards/day (default `15`), and enforce a daily new-card cap of **`1–2`** cards/day (default `2`) with optional single-day burst override that resets at next `dayStart`. | `T6` retention & daily-cap boundary test (exit `0`) |
| `REQ-010` | P0 | FM-6 | `EV-10` | M2 | When overdue due-cards exceed the daily review cap (e.g., `150` overdue cards after a missed week), the Catch-Up Scheduler shall select at most `dailyReviewCap` highest-leverage items (prioritizing lowest stability / highest lapse risk and elapsed-time graceful FSRS-6 decay, never resetting stability to Day 1), hide raw total backlog behind a calm `"Today's 15"` queue, and compute projected catch-up days cleanly. | `T6` missed-week 150-card backlog test (exit `0`) |
| `REQ-011` | P1 | FM-1, FM-6 | `EV-10` | M2 | When the learner activates **5-Minute Low-Energy Floor Mode**, the Mastery Scheduler shall suppress new concepts/cards, serve at most `3–5` high-retrievability (`R >= 0.75`) or saved-visual review items, and count completion as preserving continuity without streak shame. | `T6` low-energy floor mode test (exit `0`) |
| `REQ-012` | P0 | FM-1 | `EV-07`, `EV-09`, `EX-01` | M3 | When a learner starts a session from Home or an active topic, the Mission Controller shall accept a 1-line mission target and run a persistent server-anchored countdown timer (`15` or `20` min, default `15`, monotonic remaining-ms state surviving browser reload), emitting visible subtle phase cues at `T-3 min` (wrap warning) and `T=0` (session lock). | `T7` mission-clock lifecycle & reload test (exit `0`) |
| `REQ-013` | P0 | FM-1, FM-6 | `EV-02`, `EV-08`, `EV-11`, `EX-01` | M3 | When the mission timer reaches `0` (or the learner clicks **Wrap & Recall**), the UI shall lock and visually obscure/hide the active lesson transcript and open a **3-Minute Screen-Off Synthesis Gate** accepting free-text or local Parakeet STT dictation (`app/api/stt/local/`) with an explicit escape/defer option (never trapping the user on broken mic/empty STT). | `T8` synthesis-gate lock + empty-STT fallback test (exit `0`) |
| `REQ-014` | P0 | FM-6 | `EV-08` | M3 | When the learner submits their blank-slate synthesis recall, the Synthesis Comparator shall display a side-by-side diff against the session's extracted KG propositions and core concepts (deterministic keyword/proposition coverage map + optional rubric-bounded LLM assist clearly tagged as non-deterministic), allowing the learner to confirm missed propositions for Mastery scheduling. | `T8` synthesis-diff comparator test (exit `0`) |
| `REQ-015` | P0 | FM-3 | `EV-09`, `BF-05` | M4 | The browser UI shall provide a 1-click **Park Tangent** action (keyboard shortcut + composer/selection action) persisted in a dedicated server store (`data/parking-lot/items.json`) and rendered in a core right-panel tab (web `localStorage` + Electron IPC layout parity), strictly **decoupled** from active turn context (`toLlmMessages` and `sideConversationEntries` shall never inject parked items automatically). | `T9` parking-lot isolation & persistence test (exit `0`) |
| `REQ-016` | P1 | FM-3 | `EV-09` | M4 | When a learner promotes a parked tangent item after a mission ends, the UI shall support 1-click launch into a fresh 15-min mission or a bounded 2-min side quest without mutating the prior session's transcript. | `T9` tangent-promotion flow test (exit `0`) |
| `REQ-017` | P0 | FM-1, FM-2 | `EV-07`, `EX-01`, `EX-02`, `UE-02`, `UE-03` | M4 | When a Java/DSA/Systems session starts in ADHD mode, the session initializer shall cap the opening Probe to `<= 3` rapid items and open Teach with a zero-prep `<= 10`-line deceptive code snippet containing one concrete trap (adversarial probing paired with `REQ-018` earned-proof checkpoints); prose blocks shall render with `<= 4–5` lines per chunk, bold load-bearing rule callout, and Tazike split-layout visual separation (user-toggleable). | `T10` ADHD formatting & opener contract test (exit `0`) |
| `REQ-018` | P0 | FM-2, FM-4, FM-5 | `EX-01`, `EX-02`, `UE-04`, `UE-05`, `UE-07`, `UE-08` | M4 | The Policy Core & UI renderer shall support and highlight explicit cue tokens: `[TRAP CHECK]` brake badge (`EX-01`), exact broken-token inline pinpoint, 1-line anti-spiral verdict header (`EX-01`), inline plain-language jargon gloss tooltip/callout on first appearance of registered domain terms (*method descriptor*, *reified*, *invariant*, etc.), and 2-part Earned-Proof Checkpoints (`EX-02`) before phase advancement carrying explicit `provenCapability` (plain factual statement of what the learner just proved) and `realCodePayoff` (concrete payoff in real Java/JVM/DSA/systems code) while rejecting hollow praise/flattery (`noFakePraise`). | `T10` cue-token & earned-proof parser/renderer test (exit `0`) |
| `REQ-019` | P1 | FM-1, FM-3 | `EV-09`, `EV-10` | M4 | The agent shall respect controllable autonomy (propose and await explicit confirmation before mutating the lesson map or extending a timer) and surface a non-intrusive 3-week micro-novelty rotation suggestion (e.g., switch modality to voice/bytecode demo) without adding new apps or settings clutter. | `T10` autonomy-confirmation guard test (exit `0`) |
| `REQ-020` | P0 | FM-2, FM-4 | `EV-01`, `EV-06`, `BF-01` | M5 | The Java/DSA Grounded Verification Service shall execute learner Java code via a strictly allowlisted toolchain (`javac`, `javap -c -p`, `java` resolved from configured JDK / `PATH`), rejecting arbitrary LLM-supplied executable paths, and return deterministic structured results (`compileOk`, `exitCode`, `stdout`, `stderr`, `bytecodeSummary`, `timedOut`, `isolationTier`). | `T11` Java/javap runner + allowlist rejection test (exit `0`) |
| `REQ-021` | P0 | FM-2 | `BF-01` | M5 | Every Java/DSA execution shall enforce process isolation: scrubbed minimal `env` (zero inherited API keys/secrets), disposable per-attempt `mkdtemp` workspace cleaned in `finally`, JVM heap cap (`-Xmx256m`, `-XX:ActiveProcessorCount=2`), hard wall-clock timeout (`<= 15s`) with POSIX process-group `SIGKILL`, `64 KiB` stdout/stderr cap, and automatic Linux `bwrap`/`unshare --net` network+FS isolation when available (visibly disclosing a degraded-isolation banner if unavailable, never silently claiming full sandbox). | `T11` secret-env-leak, infinite-loop kill, & isolation tests (exit `0`) |
| `REQ-022` | P0 | FM-2, FM-4 | `EV-01` | M5 | When a learner pastes raw compiler/runtime tracebacks or repeatedly fails without attempting a hypothesis (`>= 2` raw traceback dumps with empty reasoning), the Anti-Crutch Guard shall intercept the submission before LLM dispatch and require a 1-line hypothesis or exact failing-line identification (countering Shen & Tamkin's `24%` Iterative AI Debugging collapse). | `T11` anti-crutch traceback-dumping gate test (exit `0`) |
| `REQ-023` | P0 | FM-4, FM-6 | `EV-04`, `BF-03` | M1/M3 | Supervisor FSM state (`hintRung`, `consecutiveMisses`, `streak`, `activeMission`, `policyViolations`) shall persist per chat in a dedicated atomic-write server sidecar (`data/supervisor/<chatId>.json`) outside `ChatRecord.messages`, so context compaction (`src/server/compaction.ts`), turn abort/retry, or browser reload never resets or loses Supervisor state. | `T3` compaction-survival & reload invariant test (exit `0`) |
| `REQ-024` | P1 | FM-1 | Governance | Meta | After human approval of this blueprint, update root `.gitignore` to ignore `.agents/` and `__report/` (omitting nonexistent `__reports/`), and append an architecture pointer + invariant summary to `AGENTS.md` while keeping `<!-- BEGIN:nextjs-agent-rules --> ... <!-- END:nextjs-agent-rules -->` and `# No guessing` byte-for-byte intact. | `T12` gitignore + AGENTS.md preservation check (exit `0`) |

---

## 4. Core Interfaces & Data Contracts (`[VERIFIED]`)

### 4.1 Deterministic Hint-Rung FSM (`H0–H7`)

```ts
export type HintRung = "H0" | "H1" | "H2" | "H3" | "H4" | "H5" | "H6" | "H7";
export type OutcomeClass = "clean" | "slip" | "hinted" | "gap" | "escape_example" | "timeout";

export interface SupervisorState {
  version: 1;
  chatId: string;
  conceptId: string | null;
  currentRung: HintRung;
  consecutiveMisses: number;
  consecutiveCleanPasses: number;
  burstMode: boolean;
  lastOutcome: OutcomeClass | null;
  activeCommitmentHash: string | null; // SHA-256 of hidden modelSolution
  revisionCountThisTurn: number;
  updatedAt: string;
}
```

| Rung | Semantics | Permitted Content | Forbidden Content | Transition Trigger |
| :--- | :--- | :--- | :--- | :--- |
| `H0` | Challenge / Burst | Deceptive `<=10`-line opener or adversarial follow-up | Hints, answers, baby steps | Default start OR `consecutiveCleanPasses >= 2` |
| `H1` | Brake Cue | `[TRAP CHECK]` + 1-line area pointer (no line/token yet) | Broken token, fix, solution | 1st miss (unestablished concept) OR learner requests gentle nudge |
| `H2` | Pinpoint | 1-line neutral verdict + exact broken token/line (`static`, cast, loop bound) | Replacement code / full rule derivation | 1st miss classified as `slip`, OR 2nd attempt after `H1` |
| `H3` | Rule / Invariant | Plain-language statement of the single load-bearing JVM/DSA invariant + jargon gloss | Applied solution code | Learner still stuck after `H2` |
| `H4` | Structural Skeleton | Partial signature / invariant table with blank slot for learner | Filled-in critical expression | Learner stuck after `H3` |
| `H5` | Worked-Example Escape Valve | Complete worked example on an **isomorphic parallel problem** + immediate fresh transfer check | Direct solution to the active target | Explicit `"example"` command OR `consecutiveMisses >= 2` on unfamiliar concept (auto-triggers, overrides rigid Socratic stall) |
| `H6` | Guided Repair | Step-by-step fix of learner's own attempt | Unexplained full rewrite | Post-`H5` transfer miss |
| `H7` | Full Solution Reveal | Verbatim `modelSolution` + earned-proof explanation request | Silent advancement without verification | Explicit learner surrender (`conclude` / give-up) only |

### 4.2 Policy Gate & Output Contract

```ts
export interface PolicyCheckInput {
  draftText: string;
  rungCeiling: HintRung;
  modelSolution?: string;
  forbiddenTokens?: readonly string[];
  turnIndex: number;
  adhdMode: boolean;
}

export interface PolicyViolation {
  code:
    | "WORD_LIMIT_EXCEEDED"      // > 125 prose words
    | "MULTI_QUESTION_TURN"      // > 1 actionable question
    | "MIXED_VERDICT_ACTION"     // verdict & action not separated by blank line
    | "SYCOPHANTIC_OPENER"       // "Great try!", "Close!", "Awesome!", etc.
    | "ANSWER_LEAK_EXACT"        // normalized modelSolution substring/AST match
    | "TURN1_OUTLINE_SPOILER"    // Turn-1 outline reveals locked conclusion
    | "CHUNK_TOO_DENSE";         // prose paragraph > 5 non-code lines
  detail: string;
}

export interface PolicyCheckResult {
  passed: boolean;
  wordCount: number;
  questionCount: number;
  violations: PolicyViolation[];
}

export interface EarnedProofCheckpoint {
  provenCapability: string;              // plain factual statement of what the learner just proved
  realCodePayoff: string;                // concrete place where it pays off in real Java/JVM/DSA/systems code
  noFakePraise: true;                    // validator rejects hollow praise/flattery ("Great job!", "Awesome job!", "You're so smart!")
}
```

### 4.3 Unified Single-Writer Mastery Ledger (`data/mastery/`)

```ts
export interface MasteryRecord {
  conceptId: string;                     // "n_..." (KG node) or "local:<uuid>"
  graphStatus: "linked" | "detached" | "local";
  label: string;
  statement: string;
  schedule: {
    due: number;                         // epoch ms
    dueDay?: string;                     // YYYY-MM-DD local study day
    stability: number;                   // S (days)
    difficulty: number;                  // D [1..10]
    elapsed_days: number;
    scheduled_days: number;
    reps: number;
    lapses: number;
    learning_steps: number;
    state: 0 | 1 | 2 | 3;                // New | Learning | Review | Relearning
    last_review: number | null;
  };
  slipCount: number;
  lastOutcome: OutcomeClass | null;
  provenance: Array<{ sourceType: "teach" | "practice" | "synthesis" | "flashcard"; chatId?: string; at: string }>;
  version: number;
}

export interface MasterySettings {
  desiredRetention: number;              // default 0.87; validated [0.70, 0.99], ADHD sustainable zone [0.85, 0.88], burnout warning >= 0.93 (src/core/mastery.ts:21-27,138-176)
  dailyReviewCap: number;                // default 15; validated [1, 100], ADHD recommended [10, 20]
  dailyNewCap: number;                   // default 2; validated [1, 100], ADHD recommended [1, 2]
  dayStartHour: number;                  // default 4
  lowEnergyFloorCount: number;           // default 4 (range [3, 5])
  oneDayBurstOverride?: { studyDay: string; extraReviews: number } | null;
}
```

> **Verified Implementation Notes (`fc0cdcb9`):**
> - `MasteryGraphStatus` in `src/core/fsrs6.ts:61` matches `"linked" | "detached" | "local"`.
> - `masteryService.recordTurnOutcomesFromTranscript` runs on settled Teach/Practice turns across all modes (`src/server/chat-handler.ts:1239-1245`), while Policy Gate, pre-dispatch gates, FSM persistence, and `adhd/` prompts remain strictly gated on `adhdMode === true`.
> - Synthesis Gate `confirm_mastery` writes directly via `masteryService.recordReview({ sourceType: "synthesis", rating: 1, outcome: "gap", requestId: "synthesis:<chatId>:<startedAtMs>:<conceptId>" })` (`app/api/missions/[chatId]/route.ts:233`).
> - `[VERIFIED]` Flashcards `dayStartHour`/`retention` read parity (`plugins/flashcards/src/backend.cjs:108-116,147-170,520-602`): `effectiveSettings(s)` aligns `counts()`, `view()` (including `settings`, `decks.due`, and `statistics`), `validTicket()`, `next-review`, `reveal-review`, and `rate-review` with `mastery.getSettings()`.

### 4.4 Mission Clock, Synthesis Gate & Tangent Parking Lot

```ts
export interface MissionState {
  version: 1;
  chatId: string;
  targetText: string;
  durationMs: 900_000 | 1_200_000;       // 15 min or 20 min
  startedAtMs: number;
  pausedAtMs: number | null;
  accumulatedPauseMs: number;
  phase: "active" | "wrap_warning" | "synthesis_locked" | "completed" | "deferred";
  synthesis?: {
    startedAtMs: number;
    submittedAtMs?: number;
    inputMode: "text" | "stt" | "mixed";
    recallText: string;
    matchedConceptIds: string[];
    missedConceptIds: string[];
    promotedToMastery: boolean;
  };
}

export interface ParkedTangent {
  id: string;                            // "tan_<uuid>"
  sourceChatId: string;
  sourceMessageId?: string;
  title: string;                         // <= 140 chars
  note?: string;                         // <= 500 chars
  status: "parked" | "promoted" | "dismissed";
  createdAt: string;
  promotedChatId?: string;
}
```

> **Verified Implementation Note (`fc0cdcb9`):** `extendMissionDuration` (`src/core/mission.ts:263-282`) + `action: "extend"` (`app/api/missions/[chatId]/route.ts`) implements the controllable-autonomy 15m -> 20m extension (`components/chat.tsx:2382`), rejecting extensions with `409` once in `synthesis_locked`, `completed`, or `deferred`.

### 4.5 Grounded Java/DSA Verification Contract

```ts
export type JavaToolAction = "compile_and_run" | "javap_inspect" | "junit_or_assert";

export interface JavaVerificationRequest {
  attemptId: string;
  action: JavaToolAction;
  className: string;                     // validated /^[A-Z][A-Za-z0-9_]{0,63}$/
  learnerSource: string;                 // <= 64 KiB
  harnessSource?: string;                // <= 64 KiB
  javapFlags?: ReadonlyArray<"-c" | "-p" | "-v" | "-l">;
  timeoutMs?: number;                    // clamped [1000, 15000]
}

export interface JavaVerificationResult {
  status: "passed" | "compile_error" | "runtime_error" | "timeout" | "blocked_env";
  isolationTier: "bwrap_net_fs" | "unshare_net" | "process_hardened_only";
  isolationNotice?: string;              // mandatory visible warning when degraded to process_hardened_only
  exitCode: number | null;
  stdout: string;                        // <= 64 KiB UTF-8 safe
  stderr: string;                        // <= 64 KiB UTF-8 safe
  truncated: boolean;
  durationMs: number;
}
```

> **Verified Implementation Note (`delulu/p2-closure`):** `bwrap_net_fs` mounts only minimal allowlisted system/JDK RO binds (`BWRAP_MINIMAL_RO_BINDS`, explicitly excluding `/`, `$HOME`, `process.cwd()`, and ancestors — `src/server/java-runner.ts:151-214`). `unshare_net` isolates network namespaces without FS bind restriction; `process_hardened_only` emits mandatory `DEGRADED_ISOLATION_NOTICE`. Compilation runs `javac -proc:none`, Step 2 uses the strict remaining `timeoutMs` budget (returning `status: "timeout"` immediately when exhausted rather than applying a `250ms` floor), default host isolation probes are memoized (bypassed when custom `options` or `probeEnv` are passed), and `src/core/anti-crutch.ts` runs JLS §3.3 `\uXXXX` Unicode escape pre-decoding plus lexical comment/string/text-block scanning to reject any colliding `class`/`interface`/`enum`/`record`/`@interface` declaration with `400`.

---

## 5. Explicit Non-Goals

1. **No multi-user authentication, cloud sync, or SaaS hosting:** Single-user local Linux web + Electron desktop ("audience of one").
2. **No external app integration stack:** No Obsidian vault sync, AnkiConnect/AnkiMCP bridge, or disconnected Notion/SQLite mastery DB (Banned Approach #2).
3. **No core agent-loop / Plugin API v1 rewrite:** Preserve `@earendil-works/pi-agent-core`, `POST /api/chat`, `GET /api/chats/[id]/stream`, `src/store/atomic-write.ts`, and existing Plugin API v1 contracts (Banned Approach #3).
4. **No fixing unrelated upstream bugs outside ADHD scope:** Pre-existing `plugins/drawing-pad` typecheck errors (`BF-07`) and upstream Claude Code CLI refusal behavior (Issue #474) are documented and preserved untouched unless separately scoped.
5. **No clinical/medical claims or automatic medical diagnosis:** Harness enforces behavioral and cognitive ergonomics only.

---

## 6. Clarification Register (All Human Alignment Gates Resolved)

All 5 architecture-inverting decisions were resolved via human `Pause-and-Ask` in Phase 2 (zero open clarification blockers):
- **M2 Single-Writer Ownership:** Core single-writer mastery service (`src/core` + `src/server`, reusing FSRS-6 pure math from `plugins/flashcards/src/scheduler.cjs`) writing `data/mastery/`, reconciling Teach, Practice, KG deletions, and Flashcards reviews (`ADR-001`).
- **M1 Provider Stream Gating:** Buffer-then-release learner-facing prose on **all** providers (stream `thinking` live; hold visible prose at `ui-stream`/`app-agent` boundary until `message_end`; 1 auto-revision + deterministic fallback) (`ADR-002`).
- **M5 Java/DSA Isolation Tier:** Hardened allowlisted runner (`javac`/`javap`/`java` only, scrubbed `env`, `-Xmx256m`, `<=15s`, `64 KiB`, `mkdtemp`) + automatic Linux `bwrap`/`unshare --net` wrapper when available, with visible degraded-isolation banner if unavailable (`ADR-003`).
- **M3/M4 Host Parity & UI Ownership:** Web-first on Linux with Electron parity via shared browser/server seams; Tangent Parking Lot as a dedicated core right-panel surface decoupled from `side-chats`; Mission Timer + Synthesis Gate in core chat shell reusing local Parakeet STT (`ADR-004`).
- **Repo Metadata Staging:** Zero root mutations during planning; `.gitignore` (`.agents/`, `__report/` only — omitting nonexistent `__reports/`) and `AGENTS.md` pointer staged in `TASKS.md` (`T12`) and `doc-deltas.md` (`ADR-005`).
