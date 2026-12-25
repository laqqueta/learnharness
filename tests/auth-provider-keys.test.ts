/**
 * THE NO-DRIFT PIN (provider-keys interlude, 2026-09-19): core/auth-keys.ts
 * AUTH_PROVIDER_KEYS claims to be exactly pi-ai's provider→env-var table
 * (minus the owner-spec exclusions). This test re-derives the TRUTH from
 * pi-ai itself and asserts exact equality — so a pi-ai upgrade that adds,
 * renames, or re-labels a provider key FAILS the gate loudly instead of
 * the table drifting silently from what pi actually reads.
 *
 * Derivation (same mechanism that generated the table): pi-ai's exports
 * map doesn't expose env-api-keys.js as a subpath, so this test
 * deep-imports it by RELATIVE path — tests may; runtime code never does.
 * findEnvKeys with a Proxy env that resolves every var name truthy returns
 * ALL the env vars a provider reads as API keys.
 *
 * Owner-spec exclusions (asserted ABSENT): github-copilot (OAuth),
 * amazon-bedrock (AWS creds), google-vertex (ADC), azure
 * (needs base URL), the cloudflare account-scoped pair; anthropic keeps
 * ANTHROPIC_API_KEY only (AUTH_TOKEN/OAUTH_TOKEN stay env-only).
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AUTH_PROVIDER_ENV_VARS, AUTH_PROVIDER_KEYS, isProviderEnvVar } from "../src/core/auth-keys.ts";
import { deepseekProvider } from "@earendil-works/pi-ai/providers/deepseek";
import { findEnvKeys } from "../node_modules/@earendil-works/pi-ai/dist/env-api-keys.js";

/** A proxy env where EVERY var name resolves truthy — findEnvKeys then
 *  returns every env var the provider reads as an API-key source. */
const truthyEnv = new Proxy({} as Record<string, string>, {
	get: (_t, key) => (typeof key === "string" ? "x" : undefined),
	has: () => true,
});

/** The truth for DeepSeek (the sole active API-key LLM provider), derived from pi-ai at test time. */
function deriveDeepSeekProvider() {
	const p = deepseekProvider();
	const keys = findEnvKeys(p.id, truthyEnv);
	assert.ok(keys && keys.length > 0, "pi-ai must declare env keys for deepseek");
	return [{ id: p.id, envVars: keys, label: p.name }];
}

describe("AUTH_PROVIDER_KEYS — the no-drift pin against pi-ai (DeepSeek sole API-key provider)", () => {
	it("is EXACTLY pi-ai's DeepSeek plain-key provider entry", () => {
		const truth = deriveDeepSeekProvider();
		const mine = [...AUTH_PROVIDER_KEYS].sort((a, b) => a.id.localeCompare(b.id));
		assert.deepEqual(
			mine.map(({ id, envVar, legacyEnvVar, label }) => ({ id, envVars: legacyEnvVar ? [envVar, legacyEnvVar] : [envVar], label })),
			truth,
			"pi-ai's DeepSeek env-key entry changed — update AUTH_PROVIDER_KEYS (src/core/auth-keys.ts)",
		);
	});

	it("retired providers and exclusions are absent", () => {
		const ids = new Set(AUTH_PROVIDER_KEYS.map((p) => p.id));
		for (const retired of ["openrouter", "openai", "anthropic", "google", "groq", "xai", "github-copilot", "amazon-bedrock", "google-vertex", "azure"]) {
			assert.ok(!ids.has(retired), `${retired} must not be listed`);
		}
	});

	it("deepseek IS the sole entry in the table", () => {
		assert.equal(AUTH_PROVIDER_KEYS.length, 1);
		assert.deepEqual(AUTH_PROVIDER_KEYS[0], { id: "deepseek", envVar: "DEEPSEEK_API_KEY", label: "DeepSeek" });
	});

	it("isProviderEnvVar: exactly the table's distinct env vars", () => {
		assert.deepEqual(AUTH_PROVIDER_ENV_VARS, new Set(["DEEPSEEK_API_KEY"]));
		assert.ok(isProviderEnvVar("DEEPSEEK_API_KEY"));
		assert.ok(!isProviderEnvVar("OPENROUTER_API_KEY"), "retired provider env var is not accepted");
		assert.ok(!isProviderEnvVar("DEEPSEEK_API_KEYS"), "typo'd name is not one");
		assert.ok(!isProviderEnvVar("DEEPGRAM_API_KEY"), "curated ≠ provider — separate surfaces");
	});
});
