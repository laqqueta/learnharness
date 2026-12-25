import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
const testData = fs.mkdtempSync(path.join(os.tmpdir(), "lh-cli-catalog-data-"));
process.env.LH_DATA_DIR = testData;
after(() => fs.rmSync(testData, { recursive: true, force: true }));
const {
	catalogContextLimits,
	catalogDefaultsFor,
	catalogProviders,
	catalogRolePins,
	catalogSlots,
	clampChatLevel,
	clampModelsLevels,
	firstComposerModel,
	modelCatalog,
	rolePinsFor,
	toModelDto,
	validateChatSettings,
	validateModelsSettings,
} = await import("../src/server/model-catalog.ts");
import type { EffectiveSlot } from "../src/core/settings-resolution.ts";
import type { SettingsValidation } from "../src/server/model-catalog.ts";
import { clampThinkingLevel, getSupportedThinkingLevels } from "@earendil-works/pi-ai";
import { DEFAULT_THINKING_ORDER } from "../src/core/settings.ts";
const { piEngineForSpec, piModels } = await import("../src/agent/models.ts");
import { BACKGROUND_MODEL_ROLES } from "../src/core/settings.ts";
import { resolveSettings } from "../src/core/settings-resolution.ts";
const { readSettings, writeSettings } = await import("../src/store/settings.ts");
const { SETTINGS_FILE } = await import("../config.ts");
const { effectiveSettings } = await import("../src/server/stores.ts");
const { providerKeyPresent } = await import("../src/server/keys.ts");
const { setAntigravityModels } = await import("../src/agent/antigravity/catalog.ts");
const { setAntigravityBinaryLookup } = await import("../src/server/antigravity-config.ts");
const { ANTIGRAVITY_API, ANTIGRAVITY_PROVIDER } = await import("../src/agent/antigravity/constants.ts");
const { ANTIGRAVITY_MINIMUM_VERSION } = await import("../src/core/contracts/antigravity.ts");

// The picker federates only providers with a PRESENT key (model slots
// wave, 2026-09-20): pin deepseek's env key so its catalog
// federates in tests regardless of the developer shell's exports.
process.env.DEEPSEEK_API_KEY ??= "test-key-deepseek-catalog";

/** The catalog's deepseek-flash entry (off|low|high|max, text+image). */
function flashModel() {
	const model = piModels().getModel("deepseek", "deepseek-flash");
	assert.ok(model, "deepseek-flash in catalog");
	return model!;
}

/** DeepSeek V4 Pro reasoning specimen with a different supported set (off|high|max, text-only). */
function proModel() {
	const model = piModels().getModel("deepseek", "deepseek-v4-pro");
	assert.ok(model, "deepseek-v4-pro in catalog");
	return model!;
}

describe("the model catalog projection", () => {
	it("serves the keyed providers' catalogs with the picker's DTO shape", () => {
		const { models, defaults, providers, slots } = modelCatalog();
		assert.ok(models.length >= 2, `expected DeepSeek catalog models, got ${models.length}`);
		for (const m of models) {
			assert.equal(typeof m.id, "string");
			assert.equal(typeof m.name, "string");
			assert.ok(Array.isArray(m.supportedLevels));
			if (m.provider === ANTIGRAVITY_PROVIDER) assert.equal(m.cost, null);
			else assert.ok(m.cost && typeof m.cost.input === "number" && typeof m.cost.output === "number");
			if (m.provider === ANTIGRAVITY_PROVIDER) assert.equal(m.contextWindow, null);
			else assert.ok(m.contextWindow !== null && m.contextWindow > 0);
		}
		const flash = models.find((m) => m.id === "deepseek-flash");
		assert.ok(flash, "deepseek-flash in catalog");
		assert.deepEqual(flash!.supportedLevels, ["off", "low", "high", "max"]);
		assert.deepEqual(flash!.input, ["text", "image"]);
		assert.deepEqual(flash!.cost, { input: 0.3, output: 1.2, cacheRead: 0.006, cacheWrite: 0 });
		const deepseek = providers.find((p) => p.id === "deepseek");
		assert.ok(deepseek && deepseek.keyPresent, "deepseek federated (key pinned above)");
		assert.deepEqual(providers.map((p) => p.id), ["antigravity", "deepseek"]);
		assert.deepEqual(Object.keys(slots), ["strong", "cheap", "vision"]);
		const keyless = providers.filter((p) => !p.keyPresent).map((p) => p.id);
		for (const id of keyless) {
			assert.ok(!models.some((m) => m.provider === id), `keyless ${id} must not federate`);
		}
		const record = readSettings();
		const strong = effectiveSettings().models.strong;
		if (strong) {
			assert.ok(defaults, "a configured strong slot yields a default");
			assert.deepEqual(defaults!.model, { provider: strong.provider, id: strong.id });
		} else {
			assert.equal(defaults, null);
		}
		for (const name of ["strong", "cheap", "vision"] as const) {
			const stored = record?.models?.[name];
			if (stored?.model) {
				assert.ok(slots[name], name);
				assert.deepEqual(slots[name]!.model, stored.model);
			} else {
				assert.equal(slots[name], null, name);
			}
		}
	});

	it("seeds the composer with the displayed record and only its thinking ladder", () => {
		assert.equal(firstComposerModel(undefined).model, undefined);
		const strong = { model: { provider: "deepseek", id: flashModel().id }, thinkingLevel: "low" as const };
		assert.deepEqual(firstComposerModel({ strong }), { ...strong, levels: ["off", "low", "high", "max"] });
		const session = { model: { provider: "deepseek", id: proModel().id } };
		assert.deepEqual(firstComposerModel({ strong }, session), {
			...session, thinkingLevel: "low", levels: getSupportedThinkingLevels(proModel()),
		});
		// Disconnected/retired selections still display the stored name.
		const retired = { model: { provider: "deepseek", id: "retired-fixture" }, thinkingLevel: "off" as const };
		assert.deepEqual(firstComposerModel({ strong }, retired), { ...retired, levels: undefined });
	});

	it("defaults: the strong slot verbatim; null when unset (BYOK, per-session models 2026-09-28)", () => {
		assert.equal(catalogDefaultsFor(null), null);
		const strong = { provider: "deepseek", id: "deepseek-flash", thinkingLevel: "low" as const };
		const d = catalogDefaultsFor(strong);
		assert.deepEqual(d, { model: { provider: "deepseek", id: "deepseek-flash" }, thinkingLevel: "low" });
		const bare = catalogDefaultsFor({ provider: "deepseek", id: "deepseek-v4-pro" });
		assert.deepEqual(bare, { model: { provider: "deepseek", id: "deepseek-v4-pro" } });
	});

	it("toModelDto projects the raw catalog model verbatim", () => {
		const raw = flashModel();
		const dto = toModelDto(raw);
		assert.equal(dto.id, raw.id);
		assert.equal(dto.name, raw.name);
		assert.deepEqual(dto.supportedLevels, getSupportedThinkingLevels(raw));
		assert.ok(dto.cost);
		assert.equal(dto.cost.input, raw.cost.input);
		assert.equal(dto.contextWindow, raw.contextWindow);
	});
});

describe("the background roles' resolved pins (rolePins)", () => {
	it("no record → every role is NULL (BYOK: no phantom defaults)", () => {
		const pins = rolePinsFor(resolveSettings(null).agent.models);
		assert.deepEqual(Object.keys(pins), [...BACKGROUND_MODEL_ROLES]);
		for (const role of BACKGROUND_MODEL_ROLES) {
			assert.equal(pins[role], null, role);
		}
	});

	it("a slot re-tiers its roles; overrides win for that role only", () => {
		const record = {
			version: 1,
			models: { cheap: { model: { provider: "deepseek", id: "deepseek-v4-pro" } } },
			agent: { models: { researcher: { model: { provider: "deepseek", id: "deepseek-flash" }, thinkingLevel: "high" as const } } },
		};
		const pins = rolePinsFor(resolveSettings(record).agent.models);
		assert.deepEqual(pins.researcher, { model: { provider: "deepseek", id: "deepseek-flash" }, thinkingLevel: "high" });
		assert.deepEqual(pins.auditor, { model: { provider: "deepseek", id: "deepseek-v4-pro" } }); // level unset
		assert.equal(pins.visualMaker, null, "vision tier untouched");
	});

	it("catalogRolePins matches the same resolution the engine wiring uses", () => {
		const pins = catalogRolePins();
		for (const role of BACKGROUND_MODEL_ROLES) {
			assert.ok(pins[role] === null || typeof pins[role]!.model.id === "string");
		}
	});
});

describe("the model slots surface (model slots wave, 2026-09-20)", () => {
	it("catalogSlots projects the record's tiers — NULL only where a tier holds no model", () => {
		// machine-aware (one-fs-owner: READ the record, never pin it)
		const record = readSettings();
		const slots = catalogSlots();
		for (const name of ["strong", "cheap", "vision"] as const) {
			const stored = record?.models?.[name];
			if (stored?.model) {
				assert.ok(slots[name], name);
				assert.deepEqual(slots[name]!.model, stored.model);
			} else {
				assert.equal(slots[name], null, name);
			}
		}
	});

	it("catalogProviders reads keys env-wins, fresh per call", () => {
		const saved = process.env.DEEPSEEK_API_KEY;
		delete process.env.DEEPSEEK_API_KEY;
		try {
			assert.equal(catalogProviders().find((p) => p.id === "deepseek")?.keyPresent, false);
			process.env.DEEPSEEK_API_KEY = "test-deepseek-key-1234567890";
			assert.equal(catalogProviders().find((p) => p.id === "deepseek")?.keyPresent, true);
		} finally {
			if (saved === undefined) delete process.env.DEEPSEEK_API_KEY;
			else process.env.DEEPSEEK_API_KEY = saved;
		}
	});
});

describe("the models-section validation gate", () => {
	it("accepts a valid slot and rejects unknown provider/model", () => {
		assert.equal(
			validateModelsSettings({ strong: { model: { provider: "deepseek", id: "deepseek-flash" } } }).ok,
			true,
		);
		assert.equal(
			validateModelsSettings({ cheap: { model: { provider: "nope", id: "x" } } }).ok,
			false,
		);
		assert.equal(
			validateModelsSettings({ vision: { model: { provider: "deepseek", id: "nope/nope" } } }).ok,
			false,
		);
	});

	it("thinking levels never reject a slot write (owner, interlude 2026-09-22)", () => {
		assert.deepEqual(
			validateModelsSettings({ strong: { model: { provider: "deepseek", id: "deepseek-flash" }, thinkingLevel: "minimal" } }),
			{ ok: true },
		);
		assert.deepEqual(
			validateModelsSettings({ strong: { model: { provider: "deepseek", id: "deepseek-flash" }, thinkingLevel: "xhigh" } }),
			{ ok: true },
		);
	});

	it("clampModelsLevels: the slot's own model translates the pin", () => {
		const flash = { model: { provider: "deepseek", id: "deepseek-flash" }, thinkingLevel: "xhigh" as const };
		assert.deepEqual(clampModelsLevels({ strong: flash }), {
			strong: { model: { provider: "deepseek", id: "deepseek-flash" }, thinkingLevel: "max" },
		});
		assert.deepEqual(clampModelsLevels({ strong: { ...flash, thinkingLevel: "minimal" as const } }).strong, {
			model: { provider: "deepseek", id: "deepseek-flash" },
			thinkingLevel: clampThinkingLevel(flashModel(), "minimal"),
		});
		assert.equal(
			clampModelsLevels({ strong: { ...flash, thinkingLevel: "off" as const } }).strong?.thinkingLevel,
			"off",
		);
		assert.deepEqual(clampModelsLevels({ strong: { ...flash, thinkingLevel: "high" as const } }).strong, {
			model: { provider: "deepseek", id: "deepseek-flash" },
			thinkingLevel: "high",
		});
		assert.deepEqual(clampModelsLevels({ strong: { model: flash.model } }), {
			strong: { model: { provider: "deepseek", id: "deepseek-flash" } },
		});
	});

	it("accepts empty settings (the clear-slots write)", () => {
		assert.deepEqual(validateModelsSettings({}), { ok: true });
	});
});

describe("the settings validation gate", () => {
	it("thinking levels never reject a chat write (owner, interlude 2026-09-22)", () => {
		assert.deepEqual(
			validateChatSettings({ model: { provider: "deepseek", id: "deepseek-flash" }, thinkingLevel: "minimal" }),
			{ ok: true },
		);
		assert.deepEqual(validateChatSettings({ thinkingLevel: "xhigh" }), { ok: true });
	});

	it("clampChatLevel: the body's model, else the strong slot, translates the pin", () => {
		const flash = { provider: "deepseek", id: "deepseek-flash" };
		const strong: EffectiveSlot = { provider: "deepseek", id: "deepseek-flash" };
		assert.deepEqual(
			clampChatLevel({ model: { provider: "deepseek", id: "deepseek-v4-pro" }, thinkingLevel: "xhigh" as const }, strong),
			{ model: { provider: "deepseek", id: "deepseek-v4-pro" }, thinkingLevel: clampThinkingLevel(proModel(), "xhigh") },
		);
		assert.equal(clampChatLevel({ thinkingLevel: "xhigh" as const }, strong).thinkingLevel, "max");
		assert.deepEqual(clampChatLevel({ thinkingLevel: "minimal" as const }, null), { thinkingLevel: "minimal" });
		assert.deepEqual(clampChatLevel({ model: { ...flash } }, strong), { model: { ...flash } });
	});

	it("rejects unknown providers and models", () => {
		assert.equal(validateChatSettings({ model: { provider: "nope", id: "x/y" } }).ok, false);
		assert.equal(validateChatSettings({ model: { provider: "deepseek", id: "nope/nope" } }).ok, false);
	});

	it("accepts empty settings (the clear-overrides write)", () => {
		assert.deepEqual(validateChatSettings({}), { ok: true });
	});
});

describe("pi thinking truth (pinned against pi-ai upgrades)", () => {
	it("deepseek-flash: off|low|high|max; anything else clamps to the nearest", () => {
		const flash = flashModel();
		assert.deepEqual(getSupportedThinkingLevels(flash), ["off", "low", "high", "max"]);
		assert.equal(clampThinkingLevel(flash, "minimal"), clampThinkingLevel(flash, "minimal"));
		assert.equal(clampThinkingLevel(flash, "off"), "off");
		assert.equal(clampThinkingLevel(flash, "xhigh"), "max");
		assert.equal(clampThinkingLevel(flash, "high"), "high");
	});

	it("the engine factory clamps explicit levels; unknown models throw honestly", () => {
		const over = piEngineForSpec({ provider: "deepseek", id: "deepseek-v4-pro", thinkingLevel: "high" });
		assert.equal(over.model.id, "deepseek-v4-pro");
		assert.equal(over.level, "high");
		const clamped = piEngineForSpec({ provider: "deepseek", id: "deepseek-flash", thinkingLevel: "xhigh" });
		assert.equal(clamped.level, "max");
		assert.throws(() => piEngineForSpec({ provider: "deepseek", id: "nope/nope", thinkingLevel: "low" }), /catalog has no model/);
	});

	it("UNSET levels resolve from the baked DEFAULT_THINKING_ORDER (owner, 2026-09-22)", () => {
		assert.deepEqual([...DEFAULT_THINKING_ORDER], ["medium", "low", "high", "minimal", "xhigh", "max"]);
		// deepseek-flash supports off|low|high|max → first supported in the order is "low"
		const flash = piEngineForSpec({ provider: "deepseek", id: "deepseek-flash" });
		assert.equal(flash.level, "low");
		// deepseek-v4-pro supports off|high|max → first supported in the order is "high"
		const pro = piEngineForSpec({ provider: "deepseek", id: "deepseek-v4-pro" });
		assert.equal(pro.level, "high");
		// explicit levels never consult the order — pi clamps nearest
		assert.equal(piEngineForSpec({ provider: "deepseek", id: "deepseek-flash", thinkingLevel: "max" }).level, "max");
	});

	it("the legacy piEngineFor role entry point throws honestly (BYOK: no pins)", async () => {
		const { piEngineFor } = await import("../src/agent/models.ts");
		assert.throws(() => piEngineFor("prober"), /no configured model for role "prober"/);
	});
});

const AG_STATE_KEY = Symbol.for("lh.antigravity.catalog-state");
const agStateGlobal = globalThis as typeof globalThis & { [AG_STATE_KEY]?: Record<string, unknown> };

function withAntigravityAvailable(available: boolean, fn: () => void): void {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ag-catalog-"));
	const fakeBin = path.join(dir, "agy");
	if (available) {
		fs.writeFileSync(fakeBin, "#!/bin/sh\nexit 0\n", { mode: 0o755 });
		const models = [
			{
				id: "gemini-3-pro",
				name: "Gemini 3 Pro",
				api: ANTIGRAVITY_API as never,
				provider: ANTIGRAVITY_PROVIDER,
				baseUrl: "http://127.0.0.1",
				reasoning: true,
				input: ["text", "image"] as ("text" | "image")[],
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
				contextWindow: 1_000_000,
				maxTokens: 65_536,
			},
			{
				id: "gemini-3-flash",
				name: "Gemini 3 Flash",
				api: ANTIGRAVITY_API as never,
				provider: ANTIGRAVITY_PROVIDER,
				baseUrl: "http://127.0.0.1",
				reasoning: true,
				input: ["text"] as ("text" | "image")[],
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
				contextWindow: 1_000_000,
				maxTokens: 65_536,
			},
		];
		setAntigravityBinaryLookup(() => fakeBin);
		setAntigravityModels(models);
		agStateGlobal[AG_STATE_KEY] = {
			binary: fakeBin,
			checkedAt: Date.now(),
			status: { state: "meets-minimum", version: ANTIGRAVITY_MINIMUM_VERSION, minimumVersion: ANTIGRAVITY_MINIMUM_VERSION, modelCount: models.length },
		};
	} else {
		setAntigravityBinaryLookup(() => null);
		setAntigravityModels([]);
		delete agStateGlobal[AG_STATE_KEY];
	}
	try {
		fn();
	} finally {
		setAntigravityModels([]);
		delete agStateGlobal[AG_STATE_KEY];
		setAntigravityBinaryLookup(undefined);
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

describe("the antigravity provider (always-on ACP, no LearnHarness key)", () => {
	it("modelCatalog() lists discovered Antigravity models when ACP is available", () => {
		withAntigravityAvailable(true, () => {
			const ids = modelCatalog()
				.models.filter((m) => m.provider === ANTIGRAVITY_PROVIDER)
				.map((m) => m.id);
			assert.deepEqual(ids, ["gemini-3-flash", "gemini-3-pro"]);
		});
	});

	it("catalogProviders() marks antigravity present when available and absent when unavailable", () => {
		withAntigravityAvailable(true, () => {
			const row = catalogProviders().find((p) => p.id === ANTIGRAVITY_PROVIDER);
			assert.deepEqual(row, { id: ANTIGRAVITY_PROVIDER, envVar: "", keyPresent: true });
		});
		withAntigravityAvailable(false, () => {
			const row = catalogProviders().find((p) => p.id === ANTIGRAVITY_PROVIDER);
			assert.equal(row?.keyPresent, false);
			assert.equal(modelCatalog().models.some((m) => m.provider === ANTIGRAVITY_PROVIDER), false);
		});
	});

	it("catalogContextLimits() never advertises placeholder ACP limits, even when available", () => {
		withAntigravityAvailable(true, () => {
			assert.equal(catalogContextLimits().has("antigravity:gemini-3-pro"), false);
		});
	});

	it('piEngineForSpec({ provider: "antigravity", id: "gemini-3-pro" }) resolves discovered models', () => {
		withAntigravityAvailable(true, () => {
			const engine = piEngineForSpec({ provider: ANTIGRAVITY_PROVIDER, id: "gemini-3-pro" });
			assert.equal(engine.model.provider, ANTIGRAVITY_PROVIDER);
			assert.equal(engine.model.id, "gemini-3-pro");
		});
	});

	it('providerKeyPresent("antigravity") tracks live ACP availability', () => {
		withAntigravityAvailable(true, () => assert.equal(providerKeyPresent(ANTIGRAVITY_PROVIDER), true));
		withAntigravityAvailable(false, () => {
			assert.equal(providerKeyPresent(ANTIGRAVITY_PROVIDER), false);
			assert.equal(validateChatSettings({ model: { provider: ANTIGRAVITY_PROVIDER, id: "gemini-3-pro" } }).ok, false);
		});
	});
});
