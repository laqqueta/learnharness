# ADR-002: DeepSeek as Sole Secondary Pi API-Key Provider

## Status
Accepted (Verified on `adhd-learning` @ `0e5482da`)

## Context
LearnHarness previously registered 36+ `pi-ai` providers via `builtinProviders()` (`@earendil-works/pi-ai/providers/all`), plus custom OpenAI-compatible endpoints, Claude Code CLI, ChatGPT web/Electron IPC, GitHub Copilot/xAI OAuth subscriptions, Gemini thought-signature repair, and Bedrock lazy shims — totaling 103 dedicated files (16,262 LOC) and heavy standalone tracing workarounds (`gcp-metadata`, OAuth modules). Antigravity ACP intentionally refuses raw plugin `inference.stream`/`complete` (`rejectAntigravityStream`) to preserve its ToS boundary, so a single lightweight API-key provider is still valuable for optional cheap background extraction/compaction and raw plugin inference.

## Chosen
1. Narrow `piModels()` (`src/agent/models.ts`) to register ONLY `deepseekProvider()` imported from `@earendil-works/pi-ai/providers/deepseek` (verified exported in `node_modules/@earendil-works/pi-ai/package.json` `"./providers/*"` -> `openAICompletionsApi()` + `DEEPSEEK_MODELS` + `DEEPSEEK_API_KEY`).
2. Narrow `AUTH_PROVIDER_KEYS` (`src/core/auth-keys.ts`) strictly to `[{ id: "deepseek", envVar: "DEEPSEEK_API_KEY", label: "DeepSeek" }]`, keeping all 7 curated `AUTH_KEYS` (Deepgram + 6 web search engines) intact.
3. Narrow `DICTATION_ENGINES` (`src/core/dictation.ts`) to `["deepgram", "parakeet", "custom"]`, removing `openai` and `groq` cloud STT.
4. Relocate `markUnadmittedUsage` / `usageWasAdmitted` into `src/agent/usage-admission.ts` and rename `subscriptionRequestOrigin` to `sameOriginRequestOrigin` in `src/server/desktop-access.ts` so all 103 retired files delete cleanly with zero broken imports.

## Rejected
1. **UI-Only Picker Allowlist Retaining `builtinProviders()`:** Rejected (Banned Consensus #1 & #3) because 16k+ LOC of dead providers, Bedrock/GoogleAuth trace workarounds, and OAuth/Electron IPC would remain compiled and maintained.
2. **Deleting `@earendil-works/pi-ai` Completely & Writing a Custom DeepSeek HTTP Client:** Rejected because `@earendil-works/pi-agent-core` depends on `@earendil-works/pi-ai` types/event-streams (`AssistantMessageEventStream`, `calculateCost`, `clampThinkingLevel`), and `deepseekProvider()` already provides tested `openai-completions` streaming with zero new dependencies.

## Consequences
- `piModels().getProviders()` returns `["deepseek"]` only; total active LLM providers = `["antigravity", "deepseek"]`.
- DeepSeek retains full support for main/side/background roles, ADHD Supervisor Policy Gate (`T3`), and raw plugin `inference.stream`/`complete`.
- `next.config.ts` and `scripts/build-server.mjs` drop OAuth flow includes and GoogleAuth (`gcp-metadata`/`json-bigint`/`bignumber.js`) tracing workarounds.

## Trigger to Revisit
Revisit only if `@earendil-works/pi-ai` removes its `./providers/deepseek` subpath export in a future major upgrade, or if the owner explicitly authorizes adding another secondary API provider.
