# TASKS — Vertical Implementation Slices (`[VERIFIED]`)

> **Status:** `[VERIFIED]` — Slices `T1`–`T8` implemented in `refactor/antigravity-first-class` (`41ed4ecc`..`d5ea9dc7`), merged into `adhd-learning` (`ac1aea68`), `AGENTS.md` graduated (`0e5482da`), and verified post-merge (`0` Must-Fix).
> **Non-Weakening Rule:** Delete ONLY the 51 dedicated retired-provider test/fixture files. Migrate surviving test fixtures to `"antigravity"` or `"deepseek"` at 100% assertion strength. Zero skipped tests, zero `eslint.config.mjs` weakenings.

---

## Traceability Summary (Zero-Orphan Check)

| Slice | Mapped `REQ-NNN` | Status | Vertical Outcome |
| :--- | :--- | :--- | :--- |
| `T1` | `REQ-001`, `REQ-009`, `REQ-010` | `[VERIFIED]` | Narrowed `auth-keys.ts` (`deepseek` only), narrowed `dictation.ts` (`deepgram`/`parakeet`/`custom`), deleted retired core contracts, legacy-safe `settings.ts`, pure `seedUnsetModelSlots()` in `settings-resolution.ts`, simplified `prices.ts` |
| `T2` | `REQ-001`, `REQ-002`, `REQ-006`, `REQ-007` | `[VERIFIED]` | Relocated `src/agent/usage-admission.ts`; deleted `src/agent/claude-code/`, `chatgpt-*`, `subscription-*`; `piModels()` registers `deepseekProvider()` only; cleaned surviving `src/agent/**` & `src/store/auth.ts` |
| `T3` | `REQ-002`, `REQ-003`, `REQ-004`, `REQ-005`, `REQ-007`, `REQ-008`, `REQ-009` | `[VERIFIED]` | Deleted retired server/API routes (`claude-code`, `custom-provider`, `subscriptions`, `remote-model-catalog`); always-on `antigravity-config.ts`; `sameOriginRequestOrigin` in `desktop-access.ts`; ephemeral auto-seeding in `stores.ts`; repurposed `POST /api/models`; narrowed `batch-stt.ts` & simplified `chat-handler.ts`, `side-chat.ts`, `plugin-inference.ts`, `pricing.ts`, `keys.ts`, `settings-body.ts` |
| `T4` | `REQ-002`, `REQ-003`, `REQ-011` | `[VERIFIED]` | Deleted 4 retired Settings components + `public/siwc/chatgpt-logo-white.svg`; top-level Antigravity + DeepSeek UX in `setup-dialog.tsx`, `antigravity-status.tsx`, `keys-section.tsx`, `model-menu.tsx`, `agent-section.tsx`, `dictation-settings.tsx`, `dictation-engines.ts`, `setup-cta.tsx`, `model-catalog.ts` |
| `T5` | `REQ-002`, `REQ-012` | `[VERIFIED]` | Deleted 6 retired Electron `.cjs` modules; stripped ChatGPT/subscription IPC and bridges from `electron/main.cjs` and `electron/preload.cjs` |
| `T6` | `REQ-013` | `[VERIFIED]` | Deleted `scripts/smoke-web-subscriptions.mjs`; updated `next.config.ts`, `scripts/build-server.mjs`, `scripts/build-core-plugins.mjs`, and `scripts/smoke-provider-runtime.mjs` for DeepSeek + Antigravity standalone verification |
| `T7` | `REQ-002`, `REQ-010`, `REQ-014` | `[VERIFIED]` | Deleted 51 dedicated retired-provider test/fixture files; migrated surviving core/ADHD tests to `"antigravity"` / `"deepseek"`; added dedicated first-class Antigravity, ephemeral auto-seeding, repurposed `POST /api/models`, and legacy-settings migration regression tests |
| `T8` | `REQ-014`, `REQ-015` | `[VERIFIED]` | Automated Zero-Residue Purge Gate; deleted `docs/{claude-code,custom-providers}.md`; regenerated `docs/plugin-api/`; synced `docs/antigravity-acp.md`, `docs/architecture.md`, `docs/getting-started.md`, `docs/README.md`, `README.md`; 4 switch-off probes + full Verification Oracle + hostile audit |

---

### T1: Core Contracts, Auth Keys, Dictation, Legacy Settings & Pure Auto-Seeder

- **Mapped `REQ-NNN`:** `REQ-001`, `REQ-009`, `REQ-010` (`SPEC.md §2–3`, `ADR-001`, `ADR-002`)
- **Slice Type:** Behavior + Contract Narrowing (pure core, zero I/O)
- **Touched Files:**
  - Delete: `src/core/contracts/chatgpt.ts`, `src/core/contracts/claude-code.ts`, `src/core/contracts/subscriptions.ts`, `src/core/custom-provider-auth.ts`
  - Edit: `src/core/auth-keys.ts`, `src/core/dictation.ts`, `src/core/settings.ts`, `src/core/settings-resolution.ts`, `src/core/prices.ts`, `src/core/contracts/models.ts`, `src/core/contracts/model-catalog-http.ts`, `src/core/index.ts`, `src/core/native-messages.ts`
- **Negative & Boundary Oracles:**
  1. `AUTH_PROVIDER_KEYS` equals `[{ id: "deepseek", envVar: "DEEPSEEK_API_KEY", label: "DeepSeek" }]`; `isProviderEnvVar("OPENAI_API_KEY") === false`; all 7 `AUTH_KEYS` entries preserved.
  2. `DICTATION_ENGINES.map(e => e.id)` equals `["deepgram", "parakeet", "custom"]`; `isDictationEngineId("openai") === false`; `isDictationEngineId("groq") === false`.
  3. `sanitizeUserSettings()` with legacy `{ claudeCode: { enabled: true }, customProvider: { baseUrl: "http://x" }, antigravity: { enabled: false }, dictation: { engine: "groq", groqModel: "whisper-large-v3" }, models: { strong: { model: { provider: "openrouter", id: "x" } } } }` never throws, drops retired sections/keys, and resolves retired `dictation.engine` safely.
  4. `seedUnsetModelSlots()` preserves explicit `antigravity` and `deepseek` pins, replaces `null` and retired-provider pins with deterministic `[strong, cheap, vision]`, and leaves `vision: null` when no Antigravity model advertises `"image"` input.
- **Switch-Off Probe:** Temporarily return `null` from `seedUnsetModelSlots` for unset slots -> new pure auto-seeding unit test MUST fail (RED); revert -> PASS (GREEN).
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/settings-pure.test.ts tests/auth-provider-keys.test.ts tests/golden-fixtures.test.ts && npm run lint
  ```
- **Rollback:** `git checkout -- src/core/` (inside worktree).

---

### T2: Agent Layer Purge, `usage-admission.ts` & Single-Provider `piModels()`

- **Mapped `REQ-NNN`:** `REQ-001`, `REQ-002`, `REQ-006`, `REQ-007` (`ADR-002`)
- **Slice Type:** Structural Deletion + Runtime Narrowing
- **Touched Files:**
  - Create: `src/agent/usage-admission.ts` (`markUnadmittedUsage`, `usageWasAdmitted`)
  - Delete: `src/agent/claude-code/**` (13 files), `src/agent/chatgpt-{bridge,request-cycle,stream}.ts` (3 files), `src/agent/subscription-{bridge,connections,request-cycle,runtime,stream}.ts` (5 files)
  - Edit: `src/agent/models.ts` (`deepseekProvider()` only, remove `builtinProviders`, Bedrock shim, Gemini signature guard, `openRouterApiKey`, `configureProviderSource`, `setModelCatalogOverlay`, Anthropic `supportsMessageThreads`), `src/agent/antigravity/acp-agent.ts` (import `usage-admission.ts`), `src/agent/app-agent.ts`, `src/agent/background-capture.ts`, `src/agent/narration-guard.ts`, `src/agent/plugin-agents.ts`, `src/agent/plugin-workers.ts`, `src/agent/side-chat.ts`, `src/agent/subagents/{extraction,pi-run}.ts`, `src/agent/teacher-agent.ts`, `src/agent/tools/{fs-shared,send-to-user}.ts`, `src/agent/worker-request-admission.ts`, `src/store/auth.ts`
- **Negative & Boundary Oracles:**
  1. `piModels().getProviders().map(p => p.id)` deep-equals `["deepseek"]`.
  2. `piEngineForSpec({ provider: "openai", id: "gpt-4.1" })` throws catalog-missing error; `piEngineForSpec({ provider: "antigravity", id: "<advertised>" })` returns `streamFn === rejectAntigravityStream` (refuses raw stream).
  3. `markUnadmittedUsage(usage)` -> `usageWasAdmitted(usage) === false`; fresh usage -> `true`.
- **Switch-Off Probe:** Temporarily bypass `rejectAntigravityStream` in `src/agent/models.ts` -> Antigravity raw-stream refusal test MUST fail (RED); revert -> PASS (GREEN).
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/antigravity-acp.test.ts tests/provider-neutral-agents.test.ts && npm run lint
  ```
- **Rollback:** `git checkout -- src/agent/ src/store/auth.ts && rm -f src/agent/usage-admission.ts`.

---

### T3: Server & API Purge, Always-On Antigravity, Auto-Seeding & Repurposed `POST /api/models`

- **Mapped `REQ-NNN`:** `REQ-002`, `REQ-003`, `REQ-004`, `REQ-005`, `REQ-007`, `REQ-008`, `REQ-009` (`ADR-001`, `ADR-003`)
- **Slice Type:** Structural Deletion + Server Behavior
- **Touched Files:**
  - Delete: `src/server/claude-code.ts`, `src/server/claude-code-config.ts`, `src/server/custom-provider.ts`, `src/server/custom-provider-auth.ts`, `src/server/custom-provider-body.ts`, `src/server/custom-provider-http.ts`, `src/server/web-subscriptions.ts`, `src/server/web-subscription-http.ts`, `src/server/remote-model-catalog.ts`, `app/api/claude-code/route.ts`, `app/api/custom-provider/route.ts`, `app/api/subscriptions/route.ts`, `app/api/subscriptions/browser/route.ts`
  - Edit: `src/server/desktop-access.ts` (`sameOriginRequestOrigin`), `src/server/antigravity.ts`, `src/server/antigravity-config.ts` (always-on + offline `NODE_ENV=test` safety), `src/server/stores.ts` (ephemeral `seedUnsetModelSlots` overlay in `effectiveSettings()`), `src/server/model-catalog.ts` (`["antigravity", "deepseek"]` + `refreshAntigravityModelsForRoute` for `POST /api/models`), `src/server/keys.ts`, `src/server/batch-stt.ts` (Parakeet + Custom only), `src/server/chat-handler.ts`, `src/server/side-chat.ts`, `src/server/plugin-inference.ts`, `src/server/pricing.ts`, `src/server/settings-body.ts`, `src/server/jobs.ts`, `src/server/observability.ts`, `src/server/index.ts`, `app/api/models/route.ts`, `instrumentation.ts`
- **Negative & Boundary Oracles:**
  1. `GET /api/antigravity` without `x-learnharness-antigravity: 1`, or with `sec-fetch-site: cross-site`, or foreign `Origin` -> `403` + `Cache-Control: no-store` + `X-Content-Type-Options: nosniff`; valid same-origin request -> `200` even with empty `data/settings.json` (no opt-in needed).
  2. `POST /api/models` triggers `refreshAntigravityCatalog({ force: true })` and returns `{ outcome: "updated" | "unchanged" | "no-providers", catalog }` with zero outbound `pi.dev` calls.
  3. `effectiveSettings()` with empty `settings.json` + mocked `antigravityModels()` returns auto-seeded `strong`/`cheap`/`vision` without writing `settings.json`; explicit `deepseek` pin survives untouched; `POST /api/stt/transcribe/openai` and `.../groq` return `404`.
  4. `PUT /api/settings/antigravity` and `PUT /api/settings/claudeCode` return `400`/`404` unknown section.
- **Switch-Off Probe:** (a) Temporarily bypass the `sameOriginRequestOrigin` check in `src/server/antigravity.ts` -> CSRF test MUST fail (RED); revert. (b) Temporarily gate `antigravityAvailable()` behind `settings.antigravity?.enabled === true` -> always-on test MUST fail (RED); revert.
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/model-catalog.test.ts tests/server-keys.test.ts tests/batch-stt.test.ts tests/plugin-inference.test.ts && npm run lint
  ```
- **Rollback:** `git checkout -- src/server/ app/api/ instrumentation.ts`.

---

### T4: Top-Level Antigravity Setup/Settings UI & Component Purge

- **Mapped `REQ-NNN`:** `REQ-002`, `REQ-003`, `REQ-011` (`ADR-001`, `ADR-003`)
- **Slice Type:** UI Refactor + Structural Deletion
- **Touched Files:**
  - Delete: `components/settings/chatgpt-connection.tsx`, `components/settings/claude-code-status.tsx`, `components/settings/subscription-client.ts`, `components/settings/subscription-connections.tsx`, `public/siwc/chatgpt-logo-white.svg`
  - Edit: `components/setup-dialog.tsx`, `components/setup-cta.tsx`, `components/settings/antigravity-status.tsx` (always-on status + `Check again`, zero toggle), `components/settings/keys-section.tsx` (Antigravity primary + DeepSeek optional API key + Search/Dictation keys), `components/settings/model-menu.tsx`, `components/settings/agent-section.tsx` (relabel refresh to Antigravity models), `components/settings/dictation-settings.tsx`, `components/dictation-engines.ts`, `components/model-catalog.ts`, `components/settings-signal.ts`, `components/settings/settings-dialog.tsx`, `components/stats-bar.tsx`, `components/usage-format.ts`, `components/chat.tsx`, `components/sidebar.tsx`, `components/graph-view.tsx`, `components/activity-dock.tsx`, `components/server-events.tsx`, `components/disclosure-store.ts`, `components/transcript-plugin-entry-actions.tsx`
- **Negative & Boundary Oracles:**
  1. `AntigravityInstallationStatus` renders live status (`not-found`, `meets-minimum`, `update-required`, `catalogError`) and `Check again` button with zero opt-in `<Toggle>` rendered.
  2. `SetupDialog` Stage 1 renders Antigravity primary status and DeepSeek API key input (`DEEPSEEK_API_KEY`) with zero Subscriptions section and zero Custom Endpoint form.
  3. `DictationSettings` lists only `deepgram`, `parakeet`, `custom` (zero `openai`/`groq` options or Groq model picker).
- **Switch-Off Probe:** Temporarily re-hide Antigravity status behind `enabled === true` in `components/settings/antigravity-status.tsx` -> Antigravity UI test MUST fail (RED); revert -> PASS (GREEN).
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/setup-dialog*.test.* tests/keys-section*.test.* tests/antigravity-*.test.* && npm run lint
  ```
- **Rollback:** `git checkout -- components/ public/siwc/`.

---

### T5: Electron Shell Purge (`main.cjs` & `preload.cjs`)

- **Mapped `REQ-NNN`:** `REQ-002`, `REQ-012`
- **Slice Type:** Structural Deletion + IPC Cleanup
- **Touched Files:**
  - Delete: `electron/chatgpt.cjs`, `electron/chatgpt-ipc.cjs`, `electron/subscriptions.cjs`, `electron/subscription-ipc.cjs`, `electron/subscription-store.cjs`, `electron/web-subscription-browser.cjs`
  - Edit: `electron/main.cjs`, `electron/preload.cjs` (and verify any remaining comment/symbol in `electron/{attachment-picker,ui-preferences,window-expansion}.cjs`)
- **Negative & Boundary Oracles:**
  1. `node --check electron/*.cjs` exits `0`.
  2. Static require-graph check across `electron/*.cjs` confirms every relative `require("./...")` target exists on disk and zero `lh:chatgpt:*` or `lh:subscriptions:*` IPC channels remain.
- **Switch-Off Probe:** Temporarily leave a stale `require("./chatgpt.cjs")` in `electron/main.cjs` -> Electron require-resolution check MUST fail (RED); revert -> PASS (GREEN).
- **Acceptance Command (exit `0`):**
  ```bash
  node --check electron/*.cjs && npm run lint
  ```
- **Rollback:** `git checkout -- electron/`.

---

### T6: Packaging, Standalone Trace & Offline Provider Runtime Smoke

- **Mapped `REQ-NNN`:** `REQ-013`
- **Slice Type:** Build & Release Verification
- **Touched Files:**
  - Delete: `scripts/smoke-web-subscriptions.mjs`
  - Edit: `next.config.ts`, `scripts/build-server.mjs`, `scripts/build-core-plugins.mjs`, `scripts/smoke-provider-runtime.mjs` (plus update non-frozen `scripts/smoke-*.mjs` custom-provider/anthropic synthetic helpers if referencing deleted routes)
- **Negative & Boundary Oracles:**
  1. `npm run build` exits `0` and produces `.next/standalone/server.js`.
  2. `node scripts/smoke-provider-runtime.mjs --standalone .next/standalone` exits `0` with `0` network attempts, verifying `deepseekProvider()` (`openai-completions`) reaches `onPayload` AND Antigravity ACP modules resolve inside standalone.
  3. Placing a dummy `foo-credentials.json` inside `.next/standalone` causes `build-server.mjs` secret guard to refuse (exit `1`).
- **Switch-Off Probe:** Temporarily point `smoke-provider-runtime.mjs` at a non-existent provider or trigger a dummy `fetch()` -> probe MUST fail (RED); revert -> PASS (GREEN).
- **Acceptance Command (exit `0`):**
  ```bash
  npm run build && node scripts/smoke-provider-runtime.mjs --standalone .next/standalone
  ```
- **Rollback:** `git checkout -- next.config.ts scripts/`.

---

### T7: Retired Test Purge, Fixture Migration & First-Class Regression Tests

- **Mapped `REQ-NNN`:** `REQ-002`, `REQ-010`, `REQ-014` (`ADR-001`, `ADR-002`, `ADR-003`)
- **Slice Type:** Test Migration + Regression Coverage
- **Touched Files:**
  - Delete: All 51 dedicated retired-provider test/helper/fixture files (see `SPEC.md §1.1`: `tests/chatgpt-*.test.*`, `tests/claude-code-*.test.*`, `tests/subscription-*.test.*`, `tests/web-subscription-*.test.*`, `tests/custom-provider-*.test.*`, `tests/custom-endpoint.test.ts`, `tests/helpers/custom-provider-*.ts`, `tests/fixtures/claude-code/*.jsonl`, `tests/openrouter-free-models.test.ts`, `tests/gemini-thought-signature.test.ts`, `tests/remote-model-catalog.test.ts`, `tests/provider-tracing.test.ts`)
  - Edit (fixture migration only — zero weakened assertions): `tests/supervisor-gate-providers.test.ts`, `tests/model-catalog.test.ts`, `tests/settings*.test.ts`, `tests/plugin-inference.test.ts`, `tests/auth-provider-keys.test.ts`, `tests/chat-flow.test.ts`, `tests/batch-stt.test.ts`, `tests/provider-neutral-agents.test.ts`, and any other surviving test referencing retired provider dummy fixtures
  - Create: `tests/antigravity-first-class.test.ts` (always-on default, non-blocking `antigravityDiscoveryNeeded`, ephemeral auto-seeding `strong`/`cheap`/`vision` + non-overwrite of explicit `deepseek`/`antigravity` pins, repurposed `POST /api/models`, legacy `settings.json` migration safety, exact 2-provider & 3-dictation-engine assertions)
- **Negative & Boundary Oracles:**
  1. Legacy `settings.json` with `openrouter` pins + `dictation.engine: "openai"` + `claudeCode: { enabled: true }` + `antigravity: { enabled: false }` loads cleanly; `effectiveSettings()` auto-seeds from mocked Antigravity models without mutating disk.
  2. Explicit user `deepseek` pin on `cheap` + unset `strong` + text-only Antigravity catalog -> `strong` auto-seeds, `cheap` stays `deepseek`, `vision` stays `null`.
  3. `tests/supervisor-gate-providers.test.ts` enforces buffer-then-release for both Antigravity ACP and DeepSeek Pi streams.
- **Switch-Off Probe:** Temporarily revert ephemeral auto-seeding in `src/server/stores.ts` -> `tests/antigravity-first-class.test.ts` MUST fail (RED); revert -> PASS (GREEN).
- **Acceptance Command (exit `0`):**
  ```bash
  NODE_ENV=test npx tsx --test tests/antigravity-first-class.test.ts tests/antigravity-acp.test.ts tests/supervisor-gate-providers.test.ts tests/p2-closure.test.ts tests/golden-fixtures.test.ts && node --test plugins/flashcards/tests/*.test.cjs
  ```
- **Rollback:** `git checkout -- tests/ && rm -f tests/antigravity-first-class.test.ts`.

---

### T8: Zero-Residue Purge Gate, Docs Sync, Plugin API Parity & Final Oracle

- **Mapped `REQ-NNN`:** `REQ-014`, `REQ-015` (`ADR-003`)
- **Slice Type:** Gate + Documentation Sync + Final Audit
- **Touched Files:**
  - Delete: `docs/claude-code.md`, `docs/custom-providers.md`
  - Edit: `docs/antigravity-acp.md`, `docs/architecture.md`, `docs/getting-started.md`, `docs/README.md`, `README.md`, regenerated `docs/plugin-api/**` (via `node scripts/build-plugin-api-reference.mjs`)
- **Negative & Boundary Oracles:**
  1. Zero-Residue Purge Gate across `src/`, `app/`, `components/`, `electron/` returns `0` matches (exit `0`).
  2. `tests/plugin-api-reference.test.ts` passes after regenerating `docs/plugin-api/`.
  3. `git diff --stat a4a6eddd..HEAD` confirms `>=15,000` net lines deleted and `0` modifications to `plugins/drawing-pad/**`, `plugins/coding-questions/**`, `tests/fixtures/golden-data/**`, or `eslint.config.mjs`.
- **Switch-Off Probe:** Temporarily reintroduce a banned retired token (`claude-code` or `OPENAI_API_KEY`) in `src/` -> Zero-Residue Purge Gate MUST fail (RED, exit `1`); revert -> PASS (GREEN, exit `0`).
- **Acceptance Command (exit `0`):**
  ```bash
  npm run lint && node scripts/build-plugin-api-reference.mjs && NODE_ENV=test npx tsx --test tests/plugin-api-reference.test.ts && node --check electron/*.cjs && npm run build && node scripts/smoke-provider-runtime.mjs --standalone .next/standalone
  ```
- **Rollback:** `git checkout -- docs/ README.md`.
