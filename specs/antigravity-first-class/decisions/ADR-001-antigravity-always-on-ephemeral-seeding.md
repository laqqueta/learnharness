# ADR-001: Always-On Antigravity Runtime & Ephemeral Slot Auto-Seeding

## Status
Accepted (Verified on `adhd-learning` @ `0e5482da`; Human-Locked Design Decisions `CL-01`, `CL-02`)

## Context
Previously, Antigravity ACP was buried behind an opt-in boolean (`settings.antigravity.enabled === true`) under Settings -> Providers -> External CLI, and all three model slots (`strong`, `cheap`, `vision`) required manual picking even when `agy` was installed and signed in. Meanwhile, LearnHarness enforces a strict read-only data law (`tests/golden-fixtures.test.ts:224`) where reading settings or opening `/api/models` must never mutate `data/settings.json` on disk, and Antigravity's advertised model list is discovered ephemerally in memory per `agy` session (`src/agent/antigravity/catalog.ts`).

## Chosen
1. **Always-On Primary Runtime:** Remove the `antigravity.enabled` opt-in/disable toggle UI and `PUT /api/settings/antigravity`. Antigravity is permanently active as the primary runtime; when `agy` is missing or outdated, status honestly reports `"not-found"` or `"update-required"` while DeepSeek remains fully usable.
2. **Non-Blocking Auto-Probe:** Cold-start `GET /api/models` returns immediately with `antigravityDiscoveryNeeded: true` (never blocking on `agy` startup; never implicitly spawning `agy` under `NODE_ENV=test`) and lets the client trigger deduplicated `GET /api/antigravity?refresh=cached` (5m success / 15s failure TTL).
3. **Deterministic Ephemeral Slot Auto-Seeding:** In `effectiveSettings()` (`src/server/stores.ts`), apply pure `seedUnsetModelSlots()` (`src/core/settings-resolution.ts`) over discovered `antigravityModels()` without writing `data/settings.json`. Explicit user pins for `"antigravity"` or `"deepseek"` are never overwritten; unset slots and retired-provider pins auto-seed to `strong = models[0]`, `cheap = first fast/flash/lite match else models[0]`, `vision = first model with input.includes("image") else null`.

## Rejected
1. **Default-On with Optional Disable Toggle (`enabled !== false`):** Rejected by human decision (`CL-02`) because keeping `PUT /api/settings/antigravity` and a disable switch preserves dead opt-in surface when Antigravity is the core runtime and missing `agy` already degrades gracefully to `not-found`.
2. **Persisting Auto-Seeded Slots into `data/settings.json` on Discovery:** Rejected because mutating `settings.json` during read/discovery violates the read-only fixture contract (`tests/golden-fixtures.test.ts`) and would bake transient `agy` model IDs into disk state before the learner explicitly saves a preference.
3. **Synchronous `agy` Probe Inside `GET /api/models`:** Rejected because `agy acp` cold-start can take several seconds and would stall page load and DeepSeek-only setups.

## Consequences
- Fresh installs with `agy` signed in work immediately with zero manual Settings opt-in and zero mandatory 3-slot manual picking (except optional DeepSeek or explicit slot overrides).
- Legacy `data/settings.json` files with `antigravity: { enabled: false }` or retired `openrouter`/`openai` pins load cleanly without throwing and never mutate on read.
- If `agy` advertises only text models, `vision` stays honestly `null` rather than guessing an unsupported vision model.

## Trigger to Revisit
Revisit only if LearnHarness adds a second native ACP CLI runtime requiring mutual selection, or if users explicitly request persisting a "disable Antigravity even when `agy` is installed" preference.
