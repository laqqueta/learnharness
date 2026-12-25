import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { createAssistantMessageEventStream, fauxAssistantMessage, normalizeContext, type Api, type Model } from "@earendil-works/pi-ai";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lh-ag-first-class-"));
const dataDir = path.join(tmp, "data");
const authFile = path.join(tmp, "auth.json");
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(authFile, "{}");
process.env.LH_DATA_DIR = dataDir;
process.env.LH_AUTH_FILE = authFile;
process.env.LH_IGNORE_ENV_KEYS = "1";
process.env.LH_ANTIGRAVITY_BINARY = "";

const { AUTH_KEYS, AUTH_PROVIDER_KEYS, isProviderEnvVar } = await import("../src/core/auth-keys.ts");
const { DICTATION_ENGINES, isDictationEngineId } = await import("../src/core/dictation.ts");
const { sanitizeUserSettings, isActiveLlmProvider } = await import("../src/core/settings.ts");
const { resolveSettings, seedUnsetModelSlots } = await import("../src/core/settings-resolution.ts");
const { piModels, piEngineForSpec } = await import("../src/agent/models.ts");
const { markUnadmittedUsage, usageWasAdmitted } = await import("../src/agent/usage-admission.ts");
const { setAntigravityModels } = await import("../src/agent/antigravity/catalog.ts");
const { ANTIGRAVITY_API, ANTIGRAVITY_PROVIDER } = await import("../src/agent/antigravity/constants.ts");
const { rejectAntigravityStream } = await import("../src/agent/antigravity/provider.ts");
const { ANTIGRAVITY_MINIMUM_VERSION } = await import("../src/core/contracts/antigravity.ts");
const { antigravityInstallationResponse } = await import("../src/server/antigravity.ts");
const { antigravityAvailable, antigravityDiscoveryNeeded, setAntigravityBinaryLookup } = await import("../src/server/antigravity-config.ts");
const { effectiveSettings } = await import("../src/server/stores.ts");
const { catalogProviders, firstComposerModel, modelCatalogHttp } = await import("../src/server/model-catalog.ts");
const { batchTranscriptionPost } = await import("../src/server/batch-stt.ts");
const { POST: postModels } = await import("../app/api/models/route.ts");
const { POST: postChats } = await import("../app/api/chats/route.ts");
const { PUT: putSettingsSection } = await import("../app/api/settings/[section]/route.ts");
const { handleChatRequest } = await import("../src/server/chat-handler.ts");
const { createTeacherAgent } = await import("../src/agent/teacher-agent.ts");
const { runningTurn } = await import("../src/server/turn-runs.ts");
const { stores } = await import("../src/server/stores.ts");
const { SETTINGS_FILE } = await import("../config.ts");

const STATE_KEY = Symbol.for("lh.antigravity.catalog-state");
const stateGlobal = globalThis as typeof globalThis & { [STATE_KEY]?: Record<string, unknown> };

function makeAntigravityModel(id: string, name: string, input: ("text" | "image")[]): Model<Api> {
	return {
		id,
		name,
		api: ANTIGRAVITY_API as Api,
		provider: ANTIGRAVITY_PROVIDER,
		baseUrl: "http://127.0.0.1",
		reasoning: true,
		input,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		contextWindow: 1_000_000,
		maxTokens: 65_536,
	};
}

function mockAvailableAntigravity(models: Model<Api>[]): () => void {
	const fakeBin = path.join(tmp, "fake-agy");
	fs.writeFileSync(fakeBin, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
	setAntigravityBinaryLookup(() => fakeBin);
	setAntigravityModels(models);
	stateGlobal[STATE_KEY] = {
		binary: fakeBin,
		checkedAt: Date.now(),
		status: {
			state: "meets-minimum",
			version: ANTIGRAVITY_MINIMUM_VERSION,
			minimumVersion: ANTIGRAVITY_MINIMUM_VERSION,
			modelCount: models.length,
		},
	};
	return () => {
		setAntigravityModels([]);
		delete stateGlobal[STATE_KEY];
		setAntigravityBinaryLookup(undefined);
	};
}

beforeEach(() => {
	fs.rmSync(SETTINGS_FILE, { force: true });
	setAntigravityModels([]);
	delete stateGlobal[STATE_KEY];
	setAntigravityBinaryLookup(undefined);
});

after(() => {
	setAntigravityModels([]);
	delete stateGlobal[STATE_KEY];
	setAntigravityBinaryLookup(undefined);
	fs.rmSync(tmp, { recursive: true, force: true });
});

describe("T1: narrowed registries, legacy settings sanitization & pure seedUnsetModelSlots", () => {
	it("narrows AUTH_PROVIDER_KEYS strictly to deepseek while preserving all 7 curated AUTH_KEYS", () => {
		assert.deepEqual(AUTH_PROVIDER_KEYS, [{ id: "deepseek", envVar: "DEEPSEEK_API_KEY", label: "DeepSeek" }]);
		assert.equal(isProviderEnvVar("DEEPSEEK_API_KEY"), true);
		assert.equal(isProviderEnvVar("OPENAI_API_KEY"), false);
		assert.equal(isProviderEnvVar("OPENROUTER_API_KEY"), false);
		assert.equal(AUTH_KEYS.length, 7);
		assert.deepEqual(
			AUTH_KEYS.map((k) => k.id),
			[
				"DEEPGRAM_API_KEY",
				"TAVILY_API_KEY",
				"BRAVE_API_KEY",
				"EXA_API_KEY",
				"FIRECRAWL_API_KEY",
				"OLLAMA_API_KEY",
				"DEEPSEEK_SEARCH_API_KEY",
			],
		);
	});

	it("narrows DICTATION_ENGINES strictly to deepgram, parakeet, custom", () => {
		assert.deepEqual(DICTATION_ENGINES.map((e) => e.id), ["deepgram", "parakeet", "custom"]);
		assert.equal(isDictationEngineId("deepgram"), true);
		assert.equal(isDictationEngineId("parakeet"), true);
		assert.equal(isDictationEngineId("custom"), true);
		assert.equal(isDictationEngineId("openai"), false);
		assert.equal(isDictationEngineId("groq"), false);
	});

	it("sanitizes legacy settings without throwing, dropping retired sections/keys safely", () => {
		const sanitized = sanitizeUserSettings({
			version: 1,
			claudeCode: { enabled: true },
			customProvider: { baseUrl: "http://localhost:11434/v1" },
			antigravity: { enabled: false },
			dictation: { engine: "groq", groqModel: "whisper-large-v3", language: "en" },
			models: {
				strong: { model: { provider: "openrouter", id: "x" } },
				cheap: { model: { provider: "deepseek", id: "deepseek-chat" } },
			},
		});
		assert.ok(sanitized);
		assert.equal("claudeCode" in sanitized, false);
		assert.equal("customProvider" in sanitized, false);
		assert.equal("antigravity" in sanitized, false);
		assert.equal(sanitized.dictation?.engine, undefined);
		assert.equal("groqModel" in (sanitized.dictation ?? {}), false);
		const resolved = resolveSettings(sanitized);
		assert.equal(resolved.dictation.engine, "deepgram");
		assert.equal(resolved.models.strong, null);
		assert.deepEqual(resolved.models.cheap, { provider: "deepseek", id: "deepseek-chat", thinkingLevel: undefined });
		assert.equal(isActiveLlmProvider("antigravity"), true);
		assert.equal(isActiveLlmProvider("deepseek"), true);
		assert.equal(isActiveLlmProvider("openrouter"), false);
	});

	it("seedUnsetModelSlots preserves active pins, replaces unset/retired pins, and keeps vision null for text-only catalogs", () => {
		const textOnly = [
			{ id: "ag-pro", name: "AG Pro", provider: "antigravity", input: ["text"] as const },
			{ id: "ag-flash", name: "AG Flash", provider: "antigravity", input: ["text"] as const },
		];
		const seededText = seedUnsetModelSlots(
			{
				strong: { provider: "openrouter", id: "legacy" },
				cheap: { provider: "deepseek", id: "deepseek-chat", thinkingLevel: "low" },
				vision: null,
			},
			textOnly,
		);
		assert.deepEqual(seededText.strong, { provider: "antigravity", id: "ag-pro" });
		assert.deepEqual(seededText.cheap, { provider: "deepseek", id: "deepseek-chat", thinkingLevel: "low" });
		assert.equal(seededText.vision, null);

		const withVision = [
			{ id: "ag-pro", name: "AG Pro", provider: "antigravity", input: ["text"] as const },
			{ id: "ag-lite-2", name: "AG Lite 2", provider: "antigravity", input: ["text", "image"] as const },
		];
		const seededAll = seedUnsetModelSlots({ strong: null, cheap: null, vision: null }, withVision);
		assert.deepEqual(seededAll.strong, { provider: "antigravity", id: "ag-pro" });
		assert.deepEqual(seededAll.cheap, { provider: "antigravity", id: "ag-lite-2" });
		assert.deepEqual(seededAll.vision, { provider: "antigravity", id: "ag-lite-2" });
	});
});

describe("T2: single-provider piModels(), rejectAntigravityStream & usage-admission", () => {
	it("registers deepseek as the sole piModels provider", () => {
		assert.deepEqual(piModels().getProviders().map((p) => p.id), ["deepseek"]);
		assert.throws(() => piEngineForSpec({ provider: "openai", id: "gpt-4.1" }), /openai catalog has no model/);
	});

	it("returns rejectAntigravityStream for advertised Antigravity models and refuses raw streaming", async () => {
		const cleanup = mockAvailableAntigravity([makeAntigravityModel("ag-pro", "AG Pro", ["text", "image"])]);
		try {
			const engine = piEngineForSpec({ provider: ANTIGRAVITY_PROVIDER, id: "ag-pro" });
			assert.equal(engine.streamFn, rejectAntigravityStream);
			const stream = engine.streamFn(engine.model, normalizeContext({ messages: [] }), {});
			const final = await stream.result();
			assert.equal(final.stopReason, "error");
			assert.match(final.errorMessage ?? "", /Antigravity is available only through managed native ACP tasks/);
		} finally {
			cleanup();
		}
	});

	it("tracks unadmitted usage via relocated usage-admission module", () => {
		const unadmitted = { totalTokens: 0 };
		const fresh = { totalTokens: 10 };
		markUnadmittedUsage(unadmitted);
		assert.equal(usageWasAdmitted(unadmitted), false);
		assert.equal(usageWasAdmitted(fresh), true);
	});
});

describe("T3: always-on Antigravity, CSRF guard, ephemeral auto-seeding & repurposed POST /api/models", () => {
	it("enforces same-origin CSRF guard on GET /api/antigravity and allows empty settings without opt-in", async () => {
		const missingHeader = await antigravityInstallationResponse(new Request("http://localhost:3000/api/antigravity"));
		assert.equal(missingHeader.status, 403);
		assert.equal(missingHeader.headers.get("cache-control"), "no-store");
		assert.equal(missingHeader.headers.get("x-content-type-options"), "nosniff");

		const crossSite = await antigravityInstallationResponse(new Request("http://localhost:3000/api/antigravity", {
			headers: { "x-learnharness-antigravity": "1", "sec-fetch-site": "cross-site" },
		}));
		assert.equal(crossSite.status, 403);

		const foreignOrigin = await antigravityInstallationResponse(new Request("http://localhost:3000/api/antigravity", {
			headers: { "x-learnharness-antigravity": "1", origin: "https://evil.example" },
		}));
		assert.equal(foreignOrigin.status, 403);

		const ok = await antigravityInstallationResponse(
			new Request("http://localhost:3000/api/antigravity?refresh=cached", {
				headers: { "x-learnharness-antigravity": "1", origin: "http://localhost:3000" },
			}),
			async (force) => ({ state: "not-found", version: null, minimumVersion: ANTIGRAVITY_MINIMUM_VERSION, ...(force ? {} : {}) }),
		);
		assert.equal(ok.status, 200);
		assert.equal(ok.headers.get("cache-control"), "no-store");
		assert.equal(ok.headers.get("x-content-type-options"), "nosniff");
	});

	it("auto-seeds effectiveSettings() ephemerally without writing settings.json and preserves explicit deepseek pins", () => {
		const cleanup = mockAvailableAntigravity([
			makeAntigravityModel("ag-pro", "AG Pro", ["text"]),
			makeAntigravityModel("ag-flash", "AG Flash", ["text", "image"]),
		]);
		try {
			assert.equal(antigravityAvailable(), true);
			assert.equal(fs.existsSync(SETTINGS_FILE), false);
			const eff = effectiveSettings();
			assert.equal(eff.models.strong?.id, "ag-pro");
			assert.equal(eff.models.cheap?.id, "ag-flash");
			assert.equal(eff.models.vision?.id, "ag-flash");
			assert.equal(eff.agent.models.researcher?.id, "ag-flash");
			assert.equal(eff.agent.models.visualMaker?.id, "ag-flash");
			assert.equal(fs.existsSync(SETTINGS_FILE), false, "read-only invariant: never writes settings.json");

			fs.writeFileSync(SETTINGS_FILE, JSON.stringify({
				version: 1,
				models: { cheap: { model: { provider: "deepseek", id: "deepseek-chat" } } },
			}));
			const withPin = effectiveSettings();
			assert.equal(withPin.models.strong?.id, "ag-pro");
			assert.equal(withPin.models.cheap?.provider, "deepseek");
			assert.equal(withPin.models.cheap?.id, "deepseek-chat");
		} finally {
			cleanup();
		}
	});

	it("catalogProviders() exposes only antigravity and deepseek; cold-start discoveryNeeded is non-blocking; POST /api/models makes zero outbound fetch calls", async () => {
		assert.deepEqual(catalogProviders().map((p) => p.id), ["antigravity", "deepseek"]);
		assert.equal(antigravityDiscoveryNeeded(), false, "NODE_ENV=test never implicitly discovers host agy binary");
		setAntigravityBinaryLookup(() => "/fake/agy");
		assert.equal(antigravityDiscoveryNeeded(), true, "installed uncached binary signals non-blocking discovery");
		assert.equal(modelCatalogHttp().antigravityDiscoveryNeeded, true);
		setAntigravityBinaryLookup(undefined);

		const prevFetch = globalThis.fetch;
		let fetchCalls = 0;
		globalThis.fetch = async () => { fetchCalls++; throw new Error("unexpected network fetch"); };
		try {
			const res = await postModels();
			assert.equal(res.status, 200);
			const body = await res.json();
			assert.equal(body.outcome, "no-providers");
			assert.deepEqual(body.catalog.providers.map((p: { id: string }) => p.id), ["antigravity", "deepseek"]);
			assert.equal(fetchCalls, 0);
		} finally {
			globalThis.fetch = prevFetch;
		}
	});

	it("rejects retired STT engines (openai/groq) with 404 and retired settings sections (antigravity/claudeCode)", async () => {
		const req = new Request("http://localhost:3000/api/stt/transcribe/openai", { method: "POST" });
		assert.equal((await batchTranscriptionPost(req, "openai")).status, 404);
		assert.equal((await batchTranscriptionPost(req, "groq")).status, 404);

		const putAg = await putSettingsSection(
			new Request("http://localhost:3000/api/settings/antigravity", { method: "PUT", body: JSON.stringify({ enabled: false }), headers: { "content-type": "application/json" } }),
			{ params: Promise.resolve({ section: "antigravity" }) },
		);
		assert.ok([400, 404].includes(putAg.status), `expected 400 or 404, got ${putAg.status}`);

		const putCc = await putSettingsSection(
			new Request("http://localhost:3000/api/settings/claudeCode", { method: "PUT", body: JSON.stringify({ enabled: true }), headers: { "content-type": "application/json" } }),
			{ params: Promise.resolve({ section: "claudeCode" }) },
		);
		assert.ok([400, 404].includes(putCc.status), `expected 400 or 404, got ${putCc.status}`);
	});

	it("POST /api/chats and firstComposerModel ignore retired provider pins and use auto-seeded Antigravity slots", async () => {
		fs.writeFileSync(SETTINGS_FILE, JSON.stringify({
			version: 1,
			models: { strong: { model: { provider: "openrouter", id: "legacy-model" } } },
		}));
		const retiredRes = await postChats(new Request("http://localhost:3000/api/chats", {
			method: "POST",
			body: JSON.stringify({ title: "Legacy check" }),
			headers: { "content-type": "application/json" },
		}));
		assert.equal(retiredRes.status, 200);
		const retiredBody = await retiredRes.json() as { id: string };
		assert.equal(stores.chatStore.getChat(retiredBody.id)?.settings?.model, undefined);
		assert.equal(firstComposerModel({ strong: { model: { provider: "openrouter", id: "legacy-model" } } }).model, undefined);

		const cleanup = mockAvailableAntigravity([makeAntigravityModel("ag-pro", "AG Pro", ["text"])]);
		try {
			const seededRes = await postChats(new Request("http://localhost:3000/api/chats", {
				method: "POST",
				body: JSON.stringify({ title: "Seeded check" }),
				headers: { "content-type": "application/json" },
			}));
			assert.equal(seededRes.status, 200);
			const seededBody = await seededRes.json() as { id: string };
			assert.deepEqual(stores.chatStore.getChat(seededBody.id)?.settings?.model, { provider: "antigravity", id: "ag-pro" });
			assert.deepEqual(firstComposerModel({ strong: { model: { provider: "openrouter", id: "legacy-model" } } }).model, { provider: "antigravity", id: "ag-pro" });
		} finally {
			cleanup();
		}
	});

	it("cold-start chat request awaits Antigravity discovery and auto-seeds unset sessions without mutating settings.json", async () => {
		const fakeAgy = path.join(tmp, "fake-cold-agy.cjs");
		fs.writeFileSync(fakeAgy, `#!${process.execPath}
const readline = require("node:readline");
if (process.argv.includes("--version")) {
	process.stdout.write("${ANTIGRAVITY_MINIMUM_VERSION}\\n");
	process.exit(0);
}
const rl = readline.createInterface({ input: process.stdin });
const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");
rl.on("line", (line) => {
	const { id, method } = JSON.parse(line);
	if (method === "initialize") send({ jsonrpc: "2.0", id, result: { protocolVersion: 1, agentInfo: { name: "Antigravity ACP Server", version: "${ANTIGRAVITY_MINIMUM_VERSION}" }, agentCapabilities: { promptCapabilities: { image: true }, mcpCapabilities: { http: true }, sessionCapabilities: { close: {} } } } });
	else if (method === "session/new") send({ jsonrpc: "2.0", id, result: { sessionId: "cold-seed-session", configOptions: [{ id: "model", type: "select", currentValue: "ag-cold-pro", options: [{ value: "ag-cold-pro", name: "AG Cold Pro" }] }] } });
	else if (method === "session/set_config_option") send({ jsonrpc: "2.0", id, result: { configOptions: [{ id: "model", type: "select", currentValue: "ag-cold-pro", options: [{ value: "ag-cold-pro", name: "AG Cold Pro" }] }] } });
	else if (method === "session/close") { send({ jsonrpc: "2.0", id, result: {} }); process.exit(0); }
});
`, { mode: 0o755 });
		setAntigravityBinaryLookup(() => fakeAgy);
		assert.equal(antigravityAvailable(), false);
		assert.equal(antigravityDiscoveryNeeded(), true);
		const chat = stores.chatStore.createChat("Cold auto-seed chat");
		let resolvedModel: { provider: string; id: string } | undefined;
		const res = await handleChatRequest(
			new Request("http://localhost:3000/api/chat", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ chatId: chat.id, input: { type: "text", text: "Hello" } }),
			}),
			(opts) => {
				resolvedModel = { provider: opts.engine!.model.provider, id: opts.engine!.model.id };
				return createTeacherAgent(undefined, {
					...opts,
					engine: {
						...opts.engine!,
						model: { ...opts.engine!.model, provider: "synthetic-cold-loop" },
						streamFn: () => {
							const stream = createAssistantMessageEventStream();
							const msg = { ...fauxAssistantMessage("Cold auto-seeded reply"), provider: "antigravity", api: ANTIGRAVITY_API as Api, model: "ag-cold-pro" };
							queueMicrotask(() => { stream.push({ type: "done", reason: "stop", message: msg }); stream.end(msg); });
							return stream;
						},
					},
				});
			},
		);
		assert.equal(res.status, 200);
		const turn = runningTurn(chat.id);
		if (turn) await new Response(turn.subscribe()).text();
		assert.deepEqual(resolvedModel, { provider: "antigravity", id: "ag-cold-pro" });
		assert.equal(fs.existsSync(SETTINGS_FILE), false, "cold auto-seed must not mutate settings.json on disk");
	});
});
