# STRICT-VERDICTS — Frozen Contracts, Verification Oracle & Honest Floors (`[VERIFIED]`)

> **Status:** `[VERIFIED]` — Enforced and verified across `refactor/antigravity-first-class` (`d5ea9dc7`) and merged `adhd-learning` (`0e5482da`).

---

## 1. `DO NOT TOUCH` Frozen Contracts & Trust Boundaries

| Boundary | Exact Path / Symbol | Invariant |
| :--- | :--- | :--- |
| **Antigravity ToS & ACP Launch** | `src/agent/antigravity/{acp-agent,acp-client,mcp-server,provider,binary,installation}.ts` | Unmodified `agy acp --stdio --include-default-customizations=false --sandbox --process-per-session`; loopback MCP `127.0.0.1:0` + 32-byte Bearer `timingSafeEqual` + exact-tool `allow_once`; zero OAuth reading/proxying; `rejectAntigravityStream` blocks raw plugin `inference.stream`/`complete` |
| **Same-Origin CSRF Guard** | `src/server/antigravity.ts`, `src/server/desktop-access.ts` (`sameOriginRequestOrigin`) | `GET /api/antigravity` requires `x-learnharness-antigravity: 1`, `sec-fetch-site !== "cross-site"`, same-origin `Origin`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` |
| **Import-Zone Architecture Law** | `eslint.config.mjs` | Zero weakening or exemptions; `src/core/**` pure TS, `src/agent/**` no `src/server`/`src/store`, `components/**` no `src/server` |
| **Frozen Plugins & Live Data** | `plugins/drawing-pad/**`, `plugins/coding-questions/**`, `data/**`, `package.json`, `package-lock.json` | Zero modifications; zero new npm packages |
| **Curated Web Search & Dictation** | `src/core/auth-keys.ts` (`AUTH_KEYS` 7 entries), `src/core/search.ts` (6 engines), `src/core/dictation.ts` (`deepgram`, `parakeet`, `custom`) | All 6 search engines (`tavily`, `brave`, `exa`, `firecrawl`, `ollama`, `deepseek-search`) and 3 non-OpenAI/non-Groq dictation engines remain 100% functional |
| **ADHD `T1–T11` Core Guarantees** | `src/core/supervisor/**`, `src/server/{supervisor-gate,mastery-service,adhd-pre-dispatch,java-runner}.ts`, `plugins/flashcards/**` | Zero regression across `T1–T11`, `p2-closure`, and `plugins/flashcards/tests/*.test.cjs` (`207/207`) |
| **Historical Golden Fixtures** | `tests/fixtures/golden-data/**` | Byte-identical read-only legacy compatibility proof (`tests/golden-fixtures.test.ts`) |
| **Git Hygiene** | Root checkout (`adhd-learning`), remote `origin` | Execute ONLY in isolated worktree `worktrees/exp-antigravity-first-class`; never merge to `adhd-learning` or push without explicit user sign-off; neutral branch/commit names only |

---

## 2. `Code > Stale Docs` & Anti-Testwashing Lock

1. **Zero Test Weakening:** Only the 51 dedicated retired-provider test/fixture files (`SPEC.md §1.1`) may be deleted. Every surviving test (including `tests/supervisor-gate-providers.test.ts`, `tests/model-catalog.test.ts`, `tests/settings*.test.ts`, `tests/plugin-inference.test.ts`, `tests/auth-provider-keys.test.ts`, `tests/chat-flow.test.ts`, `tests/batch-stt.test.ts`) must keep full assertion strength with fixtures migrated to `"antigravity"` or `"deepseek"`. Zero `.skip` additions.
2. **Evidence-Only Claims:** Every file deletion count, LOC delta, grep count, and command exit code must come directly from raw post-final-edit command outputs inside the worktree.

---

## 3. Mandatory Ruler Red-Team Switch-Off Probes

| Probe | Temporary Sabotage | Expected RED Signal | Reverted GREEN Signal |
| :--- | :--- | :--- | :--- |
| **P1: Zero-Residue Gate** | Insert retired token (`claude-code` or `OPENAI_API_KEY`) in a `src/` file | Purge Gate exits `1` (non-zero match) | Gate exits `0` (`0` matches) |
| **P2: First-Class Default-On & Auto-Seed** | Revert `effectiveSettings()` auto-seeding or always-on admission | `tests/antigravity-first-class.test.ts` fails | `tests/antigravity-first-class.test.ts` PASS |
| **P3: ToS & Same-Origin Guard** | Bypass `rejectAntigravityStream` OR bypass `sameOriginRequestOrigin` in `src/server/antigravity.ts` | Security assertions fail | Security tests PASS |
| **P4: Supervisor Policy Gate (`T3`)** | Verify unmodified buffer-then-release on Antigravity ACP + DeepSeek Pi | `tests/supervisor-gate-providers.test.ts` proves leak blocked & H3 survives compaction | `100%` PASS |

---

## 4. Verification Oracle (All 7 Post-Final-Edit Gates)

```bash
# 1. Zero-Residue Purge Gate (0 matches across production runtime trees)
! rg -n "claude-code|chatgpt|github-copilot|xai-subscription|custom-provider|CUSTOM_OPENAI_API_KEY|openrouter|openai-codex|bedrock-converse-stream|anthropic-messages|google-generative-ai|builtinProviders|OPENAI_API_KEY|GROQ_API_KEY" src app components electron
```

```bash
# 2. Exact Provider & Dictation Surface + First-Class Antigravity + ADHD + Flashcards
NODE_ENV=test npx tsx --test tests/antigravity-first-class.test.ts tests/antigravity-acp.test.ts tests/supervisor-gate-providers.test.ts tests/p2-closure.test.ts tests/golden-fixtures.test.ts
node --test plugins/flashcards/tests/*.test.cjs
```

```bash
# 3. Full Lint & Scoped Typecheck (0 errors outside 4 pre-existing frozen plugins/drawing-pad/ errors)
npm run lint
npm run typecheck
```

```bash
# 4. Full Test Suite (0 new failures vs a4a6eddd baseline; 0 newly skipped tests)
npm test
```

```bash
# 5. Production Build, Electron Syntax & Offline DeepSeek/Antigravity Standalone Smoke
npm run build
node --check electron/*.cjs
node scripts/smoke-provider-runtime.mjs --standalone .next/standalone
```

```bash
# 6. Net Subtraction Accounting (>=15,000 net LOC deleted, 103 dedicated files gone)
git diff --stat a4a6eddd..HEAD
```

---

## 5. Pre-Existing Baselines & Honest Floors

1. **Pre-existing `npm run typecheck` baseline (`a4a6eddd`):** 4 errors exclusively inside frozen `plugins/drawing-pad/{src/main.ts:57,270,273,tests/frontend.test.ts:174}`; `0` errors allowed anywhere in `app/`, `components/`, `src/`, `tests/`, `plugins/flashcards/`, `plugins/coding-questions/`.
2. **Pre-existing `npm test` baseline (`a4a6eddd`):** `tests/chatgpt-dev-ipc.test.ts:67` is deleted by this purge; at most `tests/jobs.test.ts:286` remains if unchanged from `a4a6eddd`; `0` new failures allowed.
3. **Transitive Third-Party Types (`node_modules/@earendil-works/pi-ai`):** Upstream `Api` TypeScript union still enumerates other transport names inside `node_modules/`; our Purge Gate scopes to LearnHarness source (`src/`, `app/`, `components/`, `electron/`).
4. **Historical Golden Fixtures & Manual Plugin Browser Scripts:** `tests/fixtures/golden-data/**` retains real historical `openrouter` / legacy message payloads verbatim to prove backward-compatible read-only deserialization (`tests/golden-fixtures.test.ts`). Manual browser scripts `plugins/coding-questions/tests/native.mjs` (frozen), `plugins/flashcards/tests/native.mjs`, and `plugins/ui-showcase/tests/isolated.mjs` are outside `npm test` and `plugins/flashcards/tests/*.test.cjs` — do not modify frozen `plugins/coding-questions/`, and document any unmigrated manual plugin smoke script transparently.
