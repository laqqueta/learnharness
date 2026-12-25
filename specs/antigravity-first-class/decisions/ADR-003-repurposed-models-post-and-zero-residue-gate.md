# ADR-003: Repurposed `POST /api/models` & Automated Zero-Residue Purge Gate

## Status
Accepted (Verified on `adhd-learning` @ `0e5482da`; Human-Locked Design Decision `CL-03`)

## Context
`src/server/remote-model-catalog.ts` (259 LOC) fetched per-provider JSON shards from `https://pi.dev/api/models/providers/<id>?types=chat` for 35+ `pi-ai` providers and persisted `data/model-catalog.json` as an overlay via `setModelCatalogOverlay`. With only Antigravity (local `agy` ACP catalog) and DeepSeek (static bundled `DEEPSEEK_MODELS`) remaining, `pi.dev` sharding is dead weight. Simultaneously, deleting 103 files across 8 directories risks leaving stale imports, dead routes, or lingering provider strings without an automated enforcement gate.

## Chosen
1. **Delete `remote-model-catalog.ts` & Repurpose `POST /api/models`:** Delete `src/server/remote-model-catalog.ts`, `tests/remote-model-catalog.test.ts`, `instrumentation.ts`'s `initializeModelCatalog()` call, and `setModelCatalogOverlay`/`withCatalogOverlay` in `src/agent/models.ts`. Repurpose `POST /api/models` (`app/api/models/route.ts`) to invoke `refreshAntigravityCatalog({ force: true })` and return `{ outcome: "updated" | "unchanged" | "no-providers", catalog }` (`ModelCatalogHttpRefreshResponse`), relabeling the Agent settings / Model Menu refresh trigger to refresh Antigravity models.
2. **Automated Zero-Residue Purge Gate:** Enforce a deterministic `rg` scan over `src/`, `app/`, `components/`, and `electron/` banning all retired provider identifiers (`claude-code`, `chatgpt`, `github-copilot`, `xai-subscription`, `custom-provider`, `CUSTOM_OPENAI_API_KEY`, `openrouter`, `openai-codex`, `bedrock-converse-stream`, `anthropic-messages`, `google-generative-ai`, `builtinProviders`, `OPENAI_API_KEY`, `GROQ_API_KEY`), verified with a RED->GREEN switch-off probe before sign-off.
3. **Generic Secret Guard in Build Scripts:** Replace provider-named credential exclusion lists (`chatgpt-credentials.json*`, `github-copilot-credentials.json*`, `xai-credentials.json*`) in `next.config.ts`, `scripts/build-server.mjs`, and `scripts/build-core-plugins.mjs` with generic `*-credentials.json*` / `/-credentials\.json/` matching so legacy local dev files remain blocked from standalone packaging without leaving retired-provider identifiers in build code.

## Rejected
1. **Deleting `POST /api/models` Completely:** Rejected by human decision (`CL-03`) because keeping `POST /api/models` wired to `refreshAntigravityCatalog({ force: true })` lets learners refresh newly advertised Antigravity models directly from the Model Menu and Agent settings without navigating back to Providers.
2. **Keeping `remote-model-catalog.ts` Just for DeepSeek:** Rejected because DeepSeek exposes a tiny static model set bundled in `@earendil-works/pi-ai` and keeping 259 LOC of `pi.dev` schema validation + compat rules contradicts the Radical Subtraction bar.

## Consequences
- Model Menu and Agent settings retain a working live catalog refresh action backed strictly by local `agy` ACP discovery (zero outbound `pi.dev` network calls).
- Zero-Residue Purge Gate provides an objective, machine-verified pass/fail oracle across all production code trees.

## Trigger to Revisit
Revisit if DeepSeek introduces frequent dynamic model releases that outpace `@earendil-works/pi-ai` package updates and justify a dedicated catalog refresh path.
