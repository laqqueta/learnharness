# PLAN — Antigravity First-Class Runtime & Full Provider Purge (`[VERIFIED]`)

> **Status:** `[VERIFIED]` — Executed inside isolated worktree `worktrees/exp-antigravity-first-class` (`refactor/antigravity-first-class` @ `d5ea9dc7`), merged into `adhd-learning` (`ac1aea68`), graduated (`0e5482da`), verified post-merge, and worktree torn down.

---

## 1. Real-Load & Operational Profile

- **Runtime Surface:** Single-user Next.js 16 (`output: "standalone"`) + Electron desktop/web learning harness (`npm run dev`, `npm run build`, `electron/main.cjs`).
- **Active Execution Flows:** Interactive tutoring/practice/prober chats (`handleChatInput`), side-chats (`side-chat.ts`), compaction (`subagentSummarizer`), KG extraction/audit, researcher/visual-maker/pdf-reader subagents, managed plugin agents/workers, and optional raw plugin inference (`src/server/plugin-inference.ts`).
- **Cold-Boot & Legacy Load Hazards:**
  1. Cold boot **without** `agy` installed -> `/api/models` returns cleanly with Antigravity `keyPresent: false`; Setup surfaces Antigravity install guide + optional DeepSeek API key without crashing.
  2. Cold boot **with** `agy` installed -> `/api/models` never blocks on `agy acp` handshake; signals `antigravityDiscoveryNeeded: true`, client triggers `GET /api/antigravity?refresh=cached`, and discovered models auto-seed unset/retired slots ephemerally.
  3. Legacy `data/settings.json` (retired `openrouter`/`openai`/`anthropic`/`chatgpt`/`claude-code`/`custom` pins, `claudeCode`, `customProvider`, `antigravity.enabled`, `dictation.engine: "openai" | "groq"`) and historical `data/chats/*.json` -> zero throw, zero disk mutation on read, retired pins degrade cleanly.
  4. Offline `NODE_ENV=test` -> zero accidental network calls or implicit `agy` subprocess spawns.

---

## 2. Three-Scale Reframing & Physical-Limit Floor

| Scale | Definition | Verdict |
| :--- | :--- | :--- |
| **Reasonable `[Banned]`** | Hide non-Antigravity/non-DeepSeek providers via UI picker allowlists or remove `<50%` (`<7,500 LOC`) while leaving `builtinProviders()`, `claude-code/`, `chatgpt*`, `subscription*`, `custom-provider*`, or Electron subscription IPC compiled in the repo | **BANNED** — retains dead attack surface, dual state machines, and cognitive drag |
| **Ambitious** | Delete `>=85%` (`>=13,000 LOC`) of retired files, switch `piModels()` to `deepseekProvider()`, and default Antigravity enabled | Incomplete — leaves opt-in plumbing, `remote-model-catalog.ts`, or retired STT/UI residue |
| **Delusional Bar (Target)** | **100% surgical purge** of all **103 dedicated retired-provider files (16,262 LOC)** + inline branches (**0** Zero-Residue hits across `src/`, `app/`, `components/`, `electron/`), **AND** always-on first-class Antigravity runtime (non-blocking auto-probe, deterministic ephemeral slot auto-seeding, repurposed `POST /api/models`, top-level Antigravity + DeepSeek UX) | **TARGET** |

### Physical-Limit Floor (Paper-Only)
- Registered Pi providers: `piModels().getProviders().length === 1` (`["deepseek"]`).
- Total active LLM providers: `2` (`["antigravity", "deepseek"]`).
- Dedicated retired-provider files on disk: `0` (down from `103` / `16,262 LOC`).
- Manual opt-in gates before Antigravity activates: `0` (always-on primary runtime).
- Unauthorized Zero-Residue matches in `src/`, `app/`, `components/`, `electron/`: `0`.
- New npm dependencies added: `0`.

---

## 3. Top-3 Banned Consensus Approaches

1. **UI-Only Picker Filtering:** Filtering `catalogProviders()` (`src/server/model-catalog.ts:168`) or dropdowns while leaving `claude-code/`, `chatgpt-*`, `subscription-*`, `custom-provider*`, or Electron subscription IPC compiled on disk.
2. **Dead-Route Stubs ("410 / No-Op Shims"):** Leaving `app/api/{claude-code,custom-provider,subscriptions}/` or empty `chatgpt-bridge.ts` / `subscription-bridge.ts` stubs instead of deleting them and simplifying every caller.
3. **Retaining `builtinProviders()` & Multi-Provider Plumbing:** Keeping `@earendil-works/pi-ai/providers/all`, the `amazon-bedrock` lazy shim, `ensureGeminiFunctionCallSignatures`, Anthropic rotating-auth `supportsMessageThreads`, `src/server/remote-model-catalog.ts` (`pi.dev` sharding), or an `antigravity.enabled` opt-in toggle.

---

## 4. Radical Deletion Targets (Verified `a4a6eddd` Inventory)

| Subsystem | Files Deleted | LOC Deleted | Replacement / Simplification |
| :--- | ---: | ---: | :--- |
| Claude Code CLI (`src/agent/claude-code/*`, `src/core/contracts/claude-code.ts`, `src/server/claude-code*`, `app/api/claude-code/route.ts`, `components/settings/claude-code-status.tsx`, `docs/claude-code.md`, 19 tests/fixtures) | 38 | ~5,400 | Deleted completely; Antigravity ACP is sole native CLI runtime |
| ChatGPT & Native Subscriptions (`src/agent/{chatgpt,subscription}-*`, `src/core/contracts/{chatgpt,subscriptions}.ts`, `src/server/web-subscription*`, `app/api/subscriptions/**`, `components/settings/{chatgpt-connection,subscription-*}.*`, `electron/{chatgpt,subscription,web-subscription}*`, `public/siwc/chatgpt-logo-white.svg`, `scripts/smoke-web-subscriptions.mjs`, 20 tests) | 44 | ~7,700 | Deleted completely; `markUnadmittedUsage`/`usageWasAdmitted` relocated to `src/agent/usage-admission.ts`; `sameOriginRequestOrigin` kept in `src/server/desktop-access.ts` |
| Custom OpenAI-Compatible Provider (`src/core/custom-provider-auth.ts`, `src/server/custom-provider*`, `app/api/custom-provider/route.ts`, `docs/custom-providers.md`, 9 tests/helpers) | 16 | ~2,200 | Deleted completely; custom STT (`api/stt/custom-key`, `dictation.engine: "custom"`) remains intact |
| Multi-Provider Sharding & Misc (`src/server/remote-model-catalog.ts`, `tests/{remote-model-catalog,openrouter-free-models,gemini-thought-signature,provider-tracing}.test.ts`) | 5 | ~960 | `POST /api/models` repurposed to `refreshAntigravityCatalog({ force: true })` (`ADR-003`) |
| **Total Dedicated Deletions** | **103** | **16,262** | Plus inline branch deletion across `src/`, `components/`, `electron/`, `next.config.ts`, `scripts/` (`>=15,000` net LOC deleted) |

---

## 5. TRIZ / Inversion & Pure-Core / Shell Architecture

- **Inversion Applied:** Instead of wrapping 36+ providers behind generic adapter abstractions, subscription request-cycles, and remote catalog overlays, invert the runtime around **one native ACP primary runtime (`antigravity`)** + **one direct OpenAI-completions API secondary (`deepseek`)**. Every cross-cutting concern (auth, pricing, context limits, catalog refresh, setup flow, Electron shell) collapses to a 2-branch explicit contract.
- **Layer Boundary Compliance (`eslint.config.mjs` — Unmodified):**
  - `src/core/**` (Pure TS, zero I/O, browser-safe): `ACTIVE_LLM_PROVIDERS`, `isActiveLlmProvider`, `seedUnsetModelSlots`, narrowed `AUTH_PROVIDER_KEYS` (`deepseek` only), narrowed `DICTATION_ENGINES` (`deepgram`, `parakeet`, `custom`), legacy-safe `sanitizeUserSettings`, simplified `prices.ts` (zero subscription predicates).
  - `src/agent/**` (No `src/server` or `src/store`): `models.ts` registering ONLY `deepseekProvider()`, `usage-admission.ts` (`markUnadmittedUsage`/`usageWasAdmitted`), untouched `src/agent/antigravity/**` (except swapping `subscription-request-cycle.ts` import -> `usage-admission.ts`).
  - `src/store/**`: `auth.ts` drops `CUSTOM_PROVIDER` / `CUSTOM_AUTH_BINDING` logic; `chats.ts` & `plugin-agent-records.ts` keep `antigravityResume` intact.
  - `src/server/**`: `antigravity-config.ts` (always-on + offline-test safe auto-probe), `antigravity.ts` (uses `sameOriginRequestOrigin` from `desktop-access.ts`), `stores.ts` (`effectiveSettings()` overlays `seedUnsetModelSlots` ephemerally when `antigravityAvailable()`), `model-catalog.ts` (`["antigravity", "deepseek"]` + repurposed `refreshAntigravityCatalog` for `POST /api/models`), `keys.ts`, `batch-stt.ts` (Parakeet + Custom only), `chat-handler.ts`, `side-chat.ts`, `plugin-inference.ts`, `pricing.ts`, `settings-body.ts`.
  - `app/**` & `components/**`: Top-level Antigravity + DeepSeek UX; zero server imports in `components/**`.
  - `electron/**`: Clean desktop shell (`main.cjs`, `preload.cjs`) with zero retired-provider IPC.

---

## 6. Dependency Justification Budget (`[PROPOSED]`)

| Package | Action | Rationale |
| :--- | :--- | :--- |
| New npm packages | **0 added** | Forbidden by constraint; zero runtime need |
| `@earendil-works/pi-ai` (`1.10.0`) | **Keep (narrowed import)** | Imports ONLY `@earendil-works/pi-ai/providers/deepseek` (`deepseekProvider()` -> `openAICompletionsApi`) + core stream/model types; drops `/providers/all`, `/api/lazy`, `/api/bedrock-converse-stream` |
| `@earendil-works/pi-agent-core` | **Keep** | Owns `Agent`, `createAppAgent` (`createAcpFrontendAgent` + DeepSeek Pi loop), `ThinkingLevel` |

---

## 7. Execution Sequence & Risk Matrix

| Stage | Slices | Pareto Checkpoint | Primary Risk & Mitigation |
| :--- | :--- | :--- | :--- |
| **1. Core & Agent** | `T1`, `T2` | Core contracts + `piModels()` = `["deepseek"]`; `src/core` & `src/agent` clean | Hidden import of `markUnadmittedUsage` -> relocated first into `src/agent/usage-admission.ts` |
| **2. Server & APIs** | `T3` | Always-on Antigravity + ephemeral auto-seeding + repurposed `POST /api/models` + zero retired routes | `NODE_ENV=test` spawning real `agy` -> explicit test-env guard on implicit discovery; CSRF parity via `sameOriginRequestOrigin` |
| **3. UI & Electron** | `T4`, `T5` | Top-level Antigravity/DeepSeek Setup & Settings + clean `electron/*.cjs` | Existing UI tests asserting old setup/keys labels -> update assertions cleanly alongside UI contract without weakening checks |
| **4. Build & Smoke** | `T6` | `npm run build` + `build-server.mjs` + offline DeepSeek/Antigravity smoke pass | Standalone bundle missing DeepSeek provider data -> verified by `scripts/smoke-provider-runtime.mjs --standalone .next/standalone` |
| **5. Tests, Docs & Red-Team** | `T7`, `T8` | 51 retired tests purged, surviving tests migrated, new regression tests + Zero-Residue Gate + 4 switch-off probes + hostile audit PASS | Stale `docs/plugin-api/` -> regenerated via `scripts/build-plugin-api-reference.mjs` |

---

## 8. Architecture Decision Records

- [ADR-001: Always-On Antigravity Runtime & Ephemeral Slot Auto-Seeding](./decisions/ADR-001-antigravity-always-on-ephemeral-seeding.md)
- [ADR-002: DeepSeek as Sole Secondary Pi API-Key Provider](./decisions/ADR-002-deepseek-sole-secondary-pi-provider.md)
- [ADR-003: Repurposed `POST /api/models` & Automated Zero-Residue Purge Gate](./decisions/ADR-003-repurposed-models-post-and-zero-residue-gate.md)
