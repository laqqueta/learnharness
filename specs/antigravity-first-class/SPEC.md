# SPEC — Antigravity First-Class Runtime & Non-Antigravity Provider Purge (`[VERIFIED]`)

> **Status:** `[VERIFIED]` — Implemented and verified on `adhd-learning` (base `a4a6eddd`, feature branch `refactor/antigravity-first-class` @ `d5ea9dc7`, `--no-ff` merge `ac1aea68`, `AGENTS.md` graduation `0e5482da`; `T1`–`T8` verified across all 7 Oracle gates, switch-off probes `RED->GREEN`, and hostile re-audit `5/5 PASS` with `0` Must-Fix).
> **Intake Mode:** `BROWNFIELD/AUDIT` on LearnHarness `0.9.3` (Next.js `^16.4.6`, React `^19.2.8`, Electron `^44.9.3`, TypeScript `^5.6.0`, `@earendil-works/pi-ai` `1.10.0`).
> **Design Authority Decisions (Locked by Human):**
> 1. **Auto-Seeding:** Ephemeral runtime overlay in `effectiveSettings()` (never mutates `data/settings.json` on read) with deterministic ordering (`strong` = first advertised, `cheap` = first fast/flash/lite else first, `vision` = first image-capable else `null`); retired-provider pins are treated as unconfigured/auto-seedable at read time.
> 2. **Always-On Antigravity:** Permanently active primary runtime with no disable toggle (remove `antigravity.enabled` toggle UI and `PUT /api/settings/antigravity`; missing `agy` reports `state: "not-found"` while DeepSeek remains usable).
> 3. **`POST /api/models`:** Delete `src/server/remote-model-catalog.ts` (`pi.dev` multi-provider sharding) and repurpose `POST /api/models` to call `refreshAntigravityCatalog({ force: true })` and return `{ outcome, catalog }`.

---

## 1. Forensic Baseline (`BROWNFIELD/AUDIT`, Verified Against `a4a6eddd`)

### 1.1 Verified On-Disk Inventory of Retiring Surface

Measured directly on `adhd-learning` @ `a4a6eddd`: **103 dedicated files / 16,262 LOC** matching retired LLM providers and cloud-STT/subscription subsystems:

| Directory | Files | LOC | Scope |
| :--- | ---: | ---: | :--- |
| `src/` | 34 | 3,828 | `src/agent/claude-code/*` (13), `chatgpt-*` (3), `subscription-*` (5), `src/core/contracts/{chatgpt,claude-code,subscriptions}.ts` (3), `src/core/custom-provider-auth.ts` (1), `src/server/{claude-code*,custom-provider*,web-subscription*,remote-model-catalog}.ts` (9) |
| `app/` | 4 | 31 | `app/api/{claude-code,custom-provider,subscriptions,subscriptions/browser}/route.ts` |
| `components/` | 4 | 692 | `components/settings/{chatgpt-connection.tsx,claude-code-status.tsx,subscription-client.ts,subscription-connections.tsx}` |
| `electron/` | 6 | 998 | `electron/{chatgpt,chatgpt-ipc,subscriptions,subscription-ipc,subscription-store,web-subscription-browser}.cjs` |
| `public/` | 1 | 6 | `public/siwc/chatgpt-logo-white.svg` |
| `scripts/` | 1 | 126 | `scripts/smoke-web-subscriptions.mjs` |
| `docs/` | 2 | 129 | `docs/claude-code.md`, `docs/custom-providers.md` |
| `tests/` | 51 | 10,452 | Retired provider tests, `tests/helpers/custom-provider-*.ts`, `tests/fixtures/claude-code/*.jsonl`, `tests/custom-endpoint.test.ts`, `tests/provider-tracing.test.ts`, `tests/remote-model-catalog.test.ts`, `tests/openrouter-free-models.test.ts`, `tests/gemini-thought-signature.test.ts` |
| **Total** | **103** | **16,262** | Plus inline retired-provider branches across `src/`, `components/`, `electron/`, `next.config.ts`, `scripts/` |

### 1.2 Verified Structural Seams & Hidden Couplings (Code > Stale Docs)

| Finding | Priority | Where | Trigger & Failure | Minimal Fix (`REQ`) | Risk if Skipped |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `F-01` | Must fix | `src/agent/antigravity/acp-agent.ts:18`, `src/server/side-chat.ts:21`, `src/server/plugin-inference.ts:10` | Deleting `src/agent/subscription-request-cycle.ts` breaks `markUnadmittedUsage` / `usageWasAdmitted` imports used by Antigravity ACP and plugin inference | Extract 10-line `src/agent/usage-admission.ts` (`REQ-007`) | Build & Antigravity turn accounting break |
| `F-02` | Must fix | `src/server/antigravity.ts:2`, `src/server/desktop-access.ts:29` | Deleting `src/server/web-subscription-http.ts` removes re-export of `subscriptionRequestOrigin` while `desktop-access.ts` retains subscription-named helper | Rename to `sameOriginRequestOrigin` in `src/server/desktop-access.ts` and import directly in `src/server/antigravity.ts` (`REQ-007`) | CSRF / same-origin guard breaks or fails Zero-Residue gate |
| `F-03` | Must fix | `node_modules/@earendil-works/pi-ai/dist/providers/deepseek.js:1-15` | Verified clean export: `deepseekProvider()` uses `openAICompletionsApi()` + `DEEPSEEK_MODELS` + `DEEPSEEK_API_KEY` via `exports["./providers/*"]` | Replace `builtinProviders()` + Bedrock lazy shim + Gemini thought-signature guard in `src/agent/models.ts:14,113-127,153-214` with `deepseekProvider()` only (`REQ-001`) | 35+ unused providers & SDKs stay loaded |
| `F-04` | Must fix | `next.config.ts:57-61,104-116`, `scripts/build-server.mjs:57,173,189-195` | `build-server.mjs:173` hard-requires `public/siwc/chatgpt-logo-white.svg` and OAuth/GoogleAuth files; repo root holds legacy `chatgpt-credentials.json` | Delete `public/siwc/chatgpt-logo-white.svg`, prune OAuth/GoogleAuth trace assertions, replace provider-named secret list with generic `*-credentials.json*` guard (`REQ-013`) | `npm run build` / `build-server.mjs` fails or leaks local dev credential file |
| `F-05` | Should fix | `tests/supervisor-gate-providers.test.ts:323-355` | Surviving ADHD `T3` test uses dummy `{ provider: "openai", id: "gpt-4.1-mini" }` and `OPENAI_API_KEY` | Migrate dummy fixture to `{ provider: "deepseek", id: "deepseek-chat" }` + `DEEPSEEK_API_KEY` (`REQ-014`) | `T3` compaction-survival test fails after `openai` removal |
| `F-06` | Cut / Simplify | `src/server/remote-model-catalog.ts:1-259`, `instrumentation.ts:7-8`, `src/agent/models.ts:62-84` | Multi-provider `pi.dev` shard fetcher + `setModelCatalogOverlay` only served 35+ `pi-ai` providers | Delete `remote-model-catalog.ts` & overlay; repurpose `POST /api/models` to `refreshAntigravityCatalog({ force: true })` (`REQ-008`) | Dead sharding code & broken `POST /api/models` button |

**Not checked:** Live `agy` binary inference quota/network behavior (offline planning only); manual browser smoke scripts inside `plugins/{coding-questions,flashcards,ui-showcase}/tests/*.mjs` (outside `npm test` and `plugins/flashcards/tests/*.test.cjs`, accounted for in `STRICT-VERDICTS.md`).

---

## 2. Requirements (`REQ-001` – `REQ-015`)

### `REQ-001` (`P0`) — Exact Two-Provider Runtime Surface
- **When** the server initializes `piModels()` (`src/agent/models.ts`), **the system shall** register ONLY `deepseekProvider()` from `@earendil-works/pi-ai/providers/deepseek` (`piModels().getProviders().map(p => p.id)` deep-equals `["deepseek"]`).
- **The system shall** narrow `AUTH_PROVIDER_KEYS` (`src/core/auth-keys.ts`) strictly to `[{ id: "deepseek", envVar: "DEEPSEEK_API_KEY", label: "DeepSeek" }]`, remove `CUSTOM_PROVIDER`, `openRouterApiKey`, `ensureGeminiFunctionCallSignatures`, `withGoogleSignatureGuard`, `configureProviderSource`, `setModelCatalogOverlay`, and the Anthropic `supportsMessageThreads` override.
- **Total active LLM provider IDs** across catalog, keys, and engine resolution shall equal `["antigravity", "deepseek"]`.

### `REQ-002` (`P0`) — Complete Deletion of Retired Provider Subsystems
- **The system shall** delete all 103 dedicated retired-provider files (Section 1.1) and all inline retired-provider branches across `src/`, `app/`, `components/`, `electron/`, `scripts/`, `public/`, `docs/`, and `tests/`.
- **The system shall not** keep dead HTTP routes (`410`/stub handlers), empty bridge modules, or UI-only picker filters hiding retired providers.

### `REQ-003` (`P0`) — Always-On Antigravity Primary Runtime
- **The system shall** treat Antigravity ACP as permanently enabled (`antigravityEnabled()` removed or unconditionally `true`), removing the `antigravity.enabled` toggle UI (`components/settings/antigravity-status.tsx`), `PUT /api/settings/antigravity`, and `SETTINGS_SECTIONS.antigravity` / `SETTINGS_SECTIONS.claudeCode` (`src/server/settings-body.ts`).
- **When** `agy` is absent or below `ANTIGRAVITY_MINIMUM_VERSION` (`1.5.28`), **the system shall** report `state: "not-found"` or `"update-required"` cleanly while keeping DeepSeek fully operational.

### `REQ-004` (`P0`) — Non-Blocking Antigravity Auto-Probe & Offline Test Isolation
- **When** `GET /api/models` serves a cold-start request with `agy` installed and uncached, **the system shall** return immediately with `antigravityDiscoveryNeeded: true` (never blocking `/api/models` on ACP process startup) and trigger a deduplicated client/status probe via `GET /api/antigravity?refresh=cached` (bounded 5-minute success TTL, 15-second failure TTL).
- **When** `NODE_ENV === "test"`, **the system shall** never spawn a real `agy` subprocess implicitly during `GET /api/models` or `effectiveSettings()`; tests inject binary/probe seams explicitly.
- **When** `agy` is missing, outdated, signed out, or fails retirement, **the system shall** surface `not-found` / `update-required` / `catalogError` without throwing from `/api/models` or `/api/antigravity`.

### `REQ-005` (`P0`) — Deterministic Ephemeral Auto-Seeding of Unset/Retired Model Slots
- **Given** discovered `antigravityModels()` (`length > 0`) and `antigravityAvailable() === true`, **when** `effectiveSettings()` resolves `models.{strong,cheap,vision}`:
  - If a slot has an explicit persisted pin whose `provider` is `"antigravity"` or `"deepseek"`, **the system shall** preserve that pin untouched (never overwriting explicit user choices).
  - If a slot is unset OR its persisted pin references a retired provider (neither `"antigravity"` nor `"deepseek"`), **the system shall** deterministically auto-seed in memory (without writing `data/settings.json`):
    - `strong`: `models[0]` (first advertised Antigravity model).
    - `cheap`: first model in `models` whose `id` or `name` matches `/(?:^|[-_\s])(flash|lite|fast)(?:$|[-_\s\d])/i`, else `models[0]`.
    - `vision`: first model in `models` with `model.input.includes("image")`, else `null` (honestly unset if no image-capable model is advertised).
- **Given** `antigravityModels()` is empty, **the system shall** leave unset/retired slots as `null` (honest refusal via `models_not_configured` unless DeepSeek pins are configured).
- **Read-only invariant:** Reading `effectiveSettings()`, `modelCatalog()`, or `settingsStore.readSettings()` shall NEVER write or mutate `data/settings.json`.

### `REQ-006` (`P0`) — Antigravity ToS & Trust Boundary Preservation
- **The system shall** preserve unmodified `agy acp --stdio --include-default-customizations=false --sandbox --process-per-session`, direct-execution loopback MCP (`127.0.0.1:0`, random 32-byte Bearer token with `timingSafeEqual`, exact-tool `allow_once` permissions), zero OAuth token reading/proxying, and `rejectAntigravityStream` (`src/agent/antigravity/provider.ts`) refusing raw plugin `inference.stream`/`complete`.

### `REQ-007` (`P0`) — Preserved Same-Origin CSRF Guard & Usage Admission Seam
- **The system shall** rename `subscriptionRequestOrigin` in `src/server/desktop-access.ts` to `sameOriginRequestOrigin`, import it directly in `src/server/antigravity.ts`, and preserve `GET /api/antigravity` guards: `x-learnharness-antigravity: 1`, `sec-fetch-site !== "cross-site"`, same-origin `Origin` check, `Cache-Control: no-store`, and `X-Content-Type-Options: nosniff`.
- **The system shall** relocate `markUnadmittedUsage` and `usageWasAdmitted` from `src/agent/subscription-request-cycle.ts` into `src/agent/usage-admission.ts` before deleting `subscription-request-cycle.ts`.

### `REQ-008` (`P0`) — Repurposed `POST /api/models` Antigravity Refresh
- **The system shall** delete `src/server/remote-model-catalog.ts` and `instrumentation.ts`'s `initializeModelCatalog()` call.
- **When** `POST /api/models` is invoked, **the system shall** call `refreshAntigravityCatalog({ force: true })` and return `200` with `{ outcome, catalog }` (`ModelCatalogHttpRefreshResponse`), where `outcome` is `"updated"` (catalog model IDs/levels changed), `"unchanged"` (Antigravity available and unchanged), or `"no-providers"` (Antigravity unavailable/not-found).
- **The UI** (`components/settings/agent-section.tsx`, `components/settings/model-menu.tsx`, `components/model-catalog.ts`) shall relabel the refresh action to refresh Antigravity models (zero `pi.dev` wording).

### `REQ-009` (`P0`) — Narrowed Dictation Engines & Preserved Web Search Scope
- **The system shall** narrow `DICTATION_ENGINES` (`src/core/dictation.ts`) strictly to `["deepgram", "parakeet", "custom"]` and remove `GROQ_DICTATION_MODELS`, `isGroqDictationModel`, `DictationSettings.groqModel`, `openAITranscriptionError`, and all `openai` / `groq` / `OPENAI_API_KEY` / `GROQ_API_KEY` paths in `src/server/batch-stt.ts`, `components/dictation-engines.ts`, and `components/settings/dictation-settings.tsx`.
- **The system shall** keep ALL 6 web search engines (`tavily`, `brave`, `exa`, `firecrawl`, `ollama`, `deepseek-search`) and all 7 curated entries in `AUTH_KEYS` (`src/core/auth-keys.ts`) 100% untouched.

### `REQ-010` (`P0`) — Legacy Data Migration & Backward-Compatibility Safety
- **When** reading legacy `data/settings.json` containing retired keys (`claudeCode`, `customProvider`, `antigravity: { enabled: false }`, `dictation: { engine: "openai" | "groq", groqModel: "..." }`, or `models.*` / `agent.models.*` pinned to retired providers like `openrouter`, `openai`, `anthropic`, `chatgpt`, `claude-code`, `custom`):
  - `sanitizeUserSettings()` shall never throw; it shall drop retired sections (`claudeCode`, `customProvider`, `antigravity`), normalize retired `dictation.engine` (`"openai"` / `"groq"`) to `undefined` (falling back via `FACTORY_SETTINGS.dictation.engine`), drop `groqModel`, and keep valid non-retired settings intact.
  - `effectiveSettings()` shall ignore retired-provider slot/role pins so unset/retired slots degrade cleanly to `null` or auto-seeded Antigravity models (`REQ-005`) without crashing routes or UI.
- **Historical `data/chats/*.json`** and `tests/fixtures/golden-data/**` containing legacy assistant message `provider` / `api` strings shall load, render, flatten via `toLlmMessages()`, and remain byte-identical under read-only inspection.

### `REQ-011` (`P1`) — Top-Level Antigravity Setup & Settings UX
- **In `components/setup-dialog.tsx`:** Stage 1 presents **Antigravity (ACP)** installation/status (`AntigravityInstallationStatus` — primary runtime with live `Check again` and setup link) first, followed by **DeepSeek API (`DEEPSEEK_API_KEY`)** as the sole optional secondary API-key input (no multi-provider dropdown, no Custom Endpoint setup, no Subscriptions section). Stage 2 displays Strong / Cheap / Vision pickers prefilled from `catalog.slots` (including auto-seeded Antigravity slots when available).
- **In `components/settings/keys-section.tsx`:** Top-level card for **Antigravity (ACP)** (always-on status + `Check again`, zero opt-in toggle), followed by **DeepSeek API** optional key row (`DEEPSEEK_API_KEY`) for background tasks / raw plugin inference, followed by existing Dictation/Search curated keys. Remove `SubscriptionConnections`, `ClaudeCodeInstallationStatus`, `CustomEndpointSetup`, and multi-provider dropdown chrome.

### `REQ-012` (`P1`) — Electron Main & Preload Purge
- **The system shall** delete all 6 retired Electron modules (`electron/{chatgpt,chatgpt-ipc,subscriptions,subscription-ipc,subscription-store,web-subscription-browser}.cjs`), strip all ChatGPT/subscription IPC handlers, child bridges, menu/window wiring, and `window.lh.{chatgpt,subscriptions,subscriptionTransport,openSubscriptionBrowser}` from `electron/main.cjs` and `electron/preload.cjs`.
- `node --check electron/*.cjs` shall exit `0` with zero missing `require()` targets.

### `REQ-013` (`P1`) — Packaging, Standalone Trace & Offline Provider Smoke
- **In `next.config.ts` & `scripts/build-server.mjs` & `scripts/build-core-plugins.mjs`:**
  - Replace provider-named credential exclusions (`chatgpt-credentials.json*`, `github-copilot-credentials.json*`, `xai-credentials.json*`) with generic `*-credentials.json*` / `/-credentials\.json/` secret refusal guards.
  - Remove `public/siwc/chatgpt-logo-white.svg`, OAuth flow includes (`pi-ai/dist/auth/oauth/*`), and GoogleAuth tracing workarounds (`gcp-metadata`, `json-bigint`, `bignumber.js`) while preserving `pi-ai/dist/providers/data/**/*` (or DeepSeek catalog data) and all non-LLM native assets (`pdfjs-dist`, `@napi-rs/canvas`, `@resvg/resvg-js`, `photon-node`, `sherpa-onnx`).
- **In `scripts/smoke-provider-runtime.mjs`:** Rewrite the offline standalone smoke gate to verify: (1) `deepseekProvider()` loads strictly inside `.next/standalone`, reaches `onPayload` on `openai-completions` with `0` network attempts; (2) Antigravity ACP runtime modules resolve cleanly inside the standalone bundle with zero network or subprocess spawns.

### `REQ-014` (`P0`) — Zero-Residue Purge Gate & Non-Weakened Test Integrity
- **Automated Zero-Residue Purge Gate:** Scanning `src/`, `app/`, `components/`, `electron/` for banned retired-provider identifiers (`claude-code`, `chatgpt`, `github-copilot`, `xai-subscription`, `custom-provider`, `CUSTOM_OPENAI_API_KEY`, `openrouter`, `openai-codex`, `bedrock-converse-stream`, `anthropic-messages`, `google-generative-ai`, `builtinProviders`, `OPENAI_API_KEY`, `GROQ_API_KEY`) shall yield **0 matches** (exit `0`).
- **Anti-Testwashing:** Delete ONLY the 51 dedicated retired-provider test/fixture files; migrate surviving test dummy fixtures (`tests/supervisor-gate-providers.test.ts`, `tests/model-catalog.test.ts`, `tests/settings*.test.ts`, `tests/plugin-inference.test.ts`, `tests/auth-provider-keys.test.ts`, `tests/chat-flow.test.ts`, `tests/batch-stt.test.ts`, `tests/provider-neutral-agents.test.ts`, etc.) to `"antigravity"` or `"deepseek"` while keeping every assertion at full strength; preserve all ADHD `T1–T11`, `p2-closure`, and Flashcards (`207/207`) tests 100% green.

### `REQ-015` (`P1`) — Evergreen Documentation & Plugin API Reference Sync
- **After code slices pass**, delete `docs/claude-code.md` and `docs/custom-providers.md`, regenerate `docs/plugin-api/` via `node scripts/build-plugin-api-reference.mjs` (verifying `tests/plugin-api-reference.test.ts` passes), and update `docs/antigravity-acp.md`, `docs/architecture.md`, `docs/getting-started.md`, `docs/README.md`, and `README.md` to reflect the always-on Antigravity + DeepSeek architecture (`doc-deltas.md`).

---

## 3. Data & Interface Contracts (`[PROPOSED]`)

```ts
// src/core/settings.ts — Allowed active LLM provider guard
export const ACTIVE_LLM_PROVIDERS = ["antigravity", "deepseek"] as const;
export type ActiveLlmProviderId = (typeof ACTIVE_LLM_PROVIDERS)[number];
export function isActiveLlmProvider(provider: string | undefined): provider is ActiveLlmProviderId;
```

```ts
// src/core/settings-resolution.ts — Pure ephemeral slot seeding helper
export interface SeedCandidateModel {
	id: string;
	name: string;
	provider: string;
	input: readonly ("text" | "image")[];
}
export function seedUnsetModelSlots(
	slots: Record<ModelSlotName, EffectiveSlot | null>,
	antigravityCatalog: readonly SeedCandidateModel[],
): Record<ModelSlotName, EffectiveSlot | null>;
```

```ts
// src/agent/usage-admission.ts — Relocated transient usage admission marker
export function markUnadmittedUsage(usage: object): void;
export function usageWasAdmitted(usage: object): boolean;

// src/server/desktop-access.ts — Renamed same-origin helper
export function sameOriginRequestOrigin(request: Request): string | undefined;
```

```ts
// src/core/auth-keys.ts & src/core/dictation.ts — Exact narrowed registries
export const AUTH_PROVIDER_KEYS: readonly AuthProviderInfo[]; // [{ id: "deepseek", envVar: "DEEPSEEK_API_KEY", label: "DeepSeek" }]
export const DICTATION_ENGINES: readonly { readonly id: "deepgram" | "parakeet" | "custom"; readonly label: string; readonly keyId?: "DEEPGRAM_API_KEY" }[];
```

---

## 4. Non-Goals

- Installing any new npm dependency or removing `@earendil-works/pi-ai` from `package.json` (only its registered provider surface narrows to `deepseekProvider()`).
- Modifying frozen `plugins/drawing-pad/**` or `plugins/coding-questions/**`, or weakening `eslint.config.mjs` layer boundaries.
- Adding OAuth flows, credential readers, HTTP proxy endpoints for Antigravity, or third-party providers beyond Antigravity + DeepSeek.
- Altering live user `data/` directories or mutating `tests/fixtures/golden-data/**`.
- Merging `refactor/antigravity-first-class` into `adhd-learning` or pushing to remote without explicit user sign-off.

---

## 5. Clarifications Register (`[NEEDS CLARIFICATION]` = 0 Open)

| ID | Question | Resolution (Human-Locked) |
| :--- | :--- | :--- |
| `CL-01` | Auto-seeding persistence & deterministic model selection | Ephemeral overlay in `effectiveSettings()` (never mutates `data/settings.json`); `strong` = `[0]`, `cheap` = first fast/flash/lite else `[0]`, `vision` = first `image`-capable else `null`; retired-provider pins auto-seedable (`REQ-005`) |
| `CL-02` | Keep optional `antigravity.enabled` disable toggle vs always-on | Always-on primary runtime with no disable toggle; remove `antigravity.enabled` UI toggle and `PUT /api/settings/antigravity`; missing `agy` reports `not-found` while DeepSeek stays usable (`REQ-003`) |
| `CL-03` | Fate of `POST /api/models` after deleting `remote-model-catalog.ts` | Keep `POST /api/models` and repurpose it to call `refreshAntigravityCatalog({ force: true })` and return `{ outcome, catalog }` (`REQ-008`) |
