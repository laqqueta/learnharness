import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import type { ModelsSettings, ModelSlotName } from "../src/core/settings.ts";

// Every app import follows isolation. No installed credentials, ambient keys,
// or provider requests: Antigravity catalog state comes from synthetic offers.
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "lh-models-repair-"));
process.env.LH_DATA_DIR = directory;
process.env.LH_AUTH_FILE = path.join(directory, "auth.json");
process.env.LH_IGNORE_ENV_KEYS = "1";
fs.writeFileSync(process.env.LH_AUTH_FILE, "{}");

const { piEngineForSpec } = await import("../src/agent/models.ts");
const { modelFromAntigravityOffer, setAntigravityModels } = await import("../src/agent/antigravity/catalog.ts");
const { setAntigravityBinaryLookup } = await import("../src/server/antigravity-config.ts");
const { ANTIGRAVITY_MINIMUM_VERSION } = await import("../src/core/contracts/antigravity.ts");
const { modelCatalog, validateModelsSettings } = await import("../src/server/model-catalog.ts");
const { resolveRoleSpec } = await import("../src/core/settings-resolution.ts");
const { readSettings: readSettingsRecord, writeSettings: writeSettingsRecord } = await import("../src/store/settings.ts");
const { PUT } = await import("../app/api/settings/[section]/route.ts");
const { clampThinkingLevel, normalizeContext } = await import("@earendil-works/pi-ai");
const STATE_KEY = Symbol.for("lh.antigravity.catalog-state");
const stateGlobal = globalThis as typeof globalThis & { [STATE_KEY]?: Record<string, unknown> };
const fakeBin = path.join(directory, "fake-agy");
fs.writeFileSync(fakeBin, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
const offered = modelFromAntigravityOffer({ id: "fixture-acp-model", name: "Fixture ACP Model" });
const agy = { provider: "antigravity", id: offered.id };
const replacement = { provider: "deepseek", id: "deepseek-flash" };
const slots: ModelSlotName[] = ["strong", "cheap", "vision"];
const initial: ModelsSettings = Object.fromEntries(slots.map((slot) => [slot, { model: agy, thinkingLevel: "high" }]));
function connection(value: boolean) {
	if (value) {
		setAntigravityBinaryLookup(() => fakeBin);
		setAntigravityModels([offered]);
		stateGlobal[STATE_KEY] = {
			binary: fakeBin,
			checkedAt: Date.now(),
			status: { state: "meets-minimum", version: ANTIGRAVITY_MINIMUM_VERSION, minimumVersion: ANTIGRAVITY_MINIMUM_VERSION, modelCount: 1 },
		};
	} else {
		setAntigravityModels([]);
		delete stateGlobal[STATE_KEY];
		setAntigravityBinaryLookup(undefined);
	}
}
async function put(body: unknown) {
	return PUT(new Request("http://localhost/api/settings/models", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ section: "models" }) });
}
beforeEach(() => {
	connection(false);
	writeSettingsRecord({ version: 1, models: initial, general: { autoUpdate: false }, graph: { rendering: false } });
});
after(() => {
	connection(false);
	fs.rmSync(directory, { recursive: true, force: true });
});

for (const slot of slots) test(`${slot} can be replaced while the other disconnected slots remain saved`, async () => {
	const response = await put({ ...initial, [slot]: { model: replacement, thinkingLevel: "xhigh" } });
	assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
	const stored = readSettingsRecord()!;
	assert.deepEqual(stored.models?.[slot], { model: replacement, thinkingLevel: "max" });
	for (const other of slots.filter((name) => name !== slot)) assert.deepEqual(stored.models?.[other], initial[other]);
	assert.deepEqual(stored.general, { autoUpdate: false });
	assert.deepEqual(stored.graph, { rendering: false });
	assert.deepEqual((await response.json()).settings, stored);
	assert(!modelCatalog().models.some((model) => model.provider === agy.provider), "saving stale pins must not make them available choices");
});

test("all three slots can be repaired successively without reconnecting", async () => {
	for (const slot of slots) {
		const response = await put({ ...readSettingsRecord()!.models, [slot]: { model: replacement } });
		assert.equal(response.status, 200);
	}
	assert.deepEqual(readSettingsRecord()!.models, Object.fromEntries(slots.map((slot) => [slot, { model: replacement }])));
});

test("thinking preferences on unchanged disconnected models can be changed, removed, and restored", async () => {
	for (const thinkingLevel of ["max", undefined, "minimal"] as const) {
		const strong = { model: agy, ...(thinkingLevel ? { thinkingLevel } : {}) };
		const response = await put({ ...initial, strong });
		assert.equal(response.status, 200);
		assert.deepEqual(readSettingsRecord()!.models?.strong, strong);
	}
	connection(true);
	const engine = piEngineForSpec({ ...agy, thinkingLevel: "minimal" });
	assert.equal(engine.level, clampThinkingLevel(offered, "minimal"), "reconnected runtime clamps the saved preference");
	assert.equal((await put(readSettingsRecord()!.models)).status, 200);
	assert.equal(readSettingsRecord()!.models?.strong?.thinkingLevel, engine.level, "known metadata still clamps on write");
});

test("introduced or replaced unknown models still reject, without writing any section", async () => {
	for (const model of [
		{ provider: agy.provider, id: "fixture-not-in-catalog" },
		{ provider: "fixture-unknown-provider", id: agy.id },
		{ provider: replacement.provider, id: "fixture-not-in-catalog" },
	]) {
		const before = readSettingsRecord();
		assert.equal((await put({ ...initial, strong: { model } })).status, 400);
		assert.deepEqual(readSettingsRecord(), before);
	}
	writeSettingsRecord({ version: 1, models: { strong: initial.strong } });
	assert.equal((await put({ strong: initial.strong, cheap: initial.strong })).status, 400, "a pin saved in one slot cannot authorize another slot");
	assert.equal((await put(initial)).status, 400, "missing slots cannot introduce disconnected models");
});

test("a role's retired slot pin is refused until the slot is explicitly repicked", async () => {
	const retired = { provider: "deepseek", id: "deepseek-retired-v0" };
	const saved = { strong: { model: replacement }, cheap: { model: retired } };
	writeSettingsRecord({ version: 1, models: saved });

	const researcher = () => {
		const spec = resolveRoleSpec("researcher", readSettingsRecord());
		assert.ok(spec);
		return spec;
	};
	assert.equal(researcher().id, retired.id);
	assert.throws(() => piEngineForSpec(researcher()), /catalog has no model/);
	assert.deepEqual(readSettingsRecord()?.models, saved);

	const repicked = { provider: "deepseek", id: "deepseek-v4-pro" };
	const response = await put({ ...saved, cheap: { model: repicked } });
	assert.equal(response.status, 200);
	assert.deepEqual(readSettingsRecord()?.models, { ...saved, cheap: { model: repicked } });
	const { model } = piEngineForSpec(researcher());
	assert.deepEqual({ provider: model.provider, id: model.id }, repicked);
});

test("a first models write cannot introduce disconnected selections", async () => {
	fs.unlinkSync(path.join(directory, "settings.json"));
	assert.equal((await put(initial)).status, 400);
	assert.equal(readSettingsRecord(), null);
});

test("a replaced stale selection cannot be reintroduced without availability", async () => {
	assert.equal((await put({ ...initial, strong: { model: replacement } })).status, 200);
	assert.equal((await put(initial)).status, 400);
	assert.deepEqual(readSettingsRecord()!.models?.strong?.model, replacement);
});

test("slot removal still replaces the whole section, including clearing all slots", async () => {
	assert.equal((await put({ cheap: initial.cheap })).status, 200);
	assert.deepEqual(readSettingsRecord()!.models, { cheap: initial.cheap });
	assert.equal((await put({})).status, 200);
	assert.deepEqual(readSettingsRecord()!.models, {});
});

test("unchanged model identity does not bypass body shape validation", async () => {
	for (const body of [
		{ ...initial, strong: { model: agy, thinkingLevel: 7 } },
		{ ...initial, strong: { thinkingLevel: "high" } },
		{ ...initial, strong: { model: { provider: agy.provider } } },
	]) assert.equal((await put(body)).status, 400);
	assert.deepEqual(readSettingsRecord()!.models, initial);
});

test("standalone catalog validation stays strict without a stored section", () => {
	assert.equal(validateModelsSettings(initial).ok, false);
	assert.equal(validateModelsSettings({ strong: { model: replacement } }).ok, true);
});

test("retained selections remain unavailable at runtime, with no API-key fallback", async () => {
	connection(true);
	const engine = piEngineForSpec(agy);
	connection(false);
	assert.equal((await put({ ...initial, cheap: { model: replacement } })).status, 200);
	assert.throws(() => piEngineForSpec(agy), /catalog has no model/);
	let requests = 0;
	const key = process.env.DEEPSEEK_API_KEY;
	process.env.DEEPSEEK_API_KEY = "fixture-must-not-be-used";
	try {
		const result = await engine.streamFn(engine.model, normalizeContext({ messages: [] }), { fetch: async () => { requests++; throw new Error("Must not dispatch"); } }).result();
		assert.equal(result.stopReason, "error");
		assert.match(result.errorMessage ?? "", /Antigravity|ACP|raw/i);
		assert.equal(requests, 0);
	} finally {
		if (key === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = key;
	}
});
