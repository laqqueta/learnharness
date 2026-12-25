/** Catalog/calculator parity replaces the old generated-table drift test. */
import assert from "node:assert/strict";
import test from "node:test";
import { calculateCost, createFauxCore, createProvider, type Usage } from "@earendil-works/pi-ai";
import { piEngineForSpec, piModels } from "../src/agent/models.ts";
import { modelFromAntigravityOffer, setAntigravityModels } from "../src/agent/antigravity/catalog.ts";
import { callCost, jobCost } from "../src/server/pricing.ts";
import { accumulateJobUsage, piUsageToStep } from "../src/core/contracts/jobs.ts";

const models = piModels().getProviders().flatMap((p) => piModels().getModels(p.id));
const nativeUsage = (input: number): Usage => ({ input, output: 1_000, cacheRead: 10_000, cacheWrite: 2_000, cacheWrite1h: 500, totalTokens: input + 13_000, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } });
const saved = (u: Usage) => ({ inputTokens: u.input, outputTokens: u.output, cacheReadTokens: u.cacheRead, cacheWriteTokens: u.cacheWrite, cacheWrite1hTokens: u.cacheWrite1h, reasoningTokens: 500 });

test("API catalog models price through Pi at every tier boundary; native CLI stays unpriced and saved usage is never mutated", () => {
	assert.ok(models.length >= 2);
	for (const model of models) {
		const sizes = [1_000, ...(model.cost.tiers ?? []).flatMap((t) => [Math.max(0, t.inputTokensAbove - 12_000), Math.max(0, t.inputTokensAbove - 12_000 + 1)])];
		for (const input of sizes) {
			const usage = nativeUsage(input);
			const call = Object.freeze(saved(usage));
			const before = structuredClone(call);
			const expected = model.provider === "antigravity" ? null : calculateCost(model, usage).total;
			assert.equal(callCost(call, `${model.provider}:${model.id}`), expected, `${model.provider}:${model.id} input=${input}`);
			assert.deepEqual(call, before);
		}
	}
});

test("a dynamically offered Antigravity model's zero rate placeholder is never a $0 estimate", () => {
	const model = modelFromAntigravityOffer({ id: "fixture-offer", name: "Fixture Offer" });
	const id = `${model.provider}:${model.id}`;
	setAntigravityModels([model]);
	try {
		assert.equal(piModels().getModel(model.provider, model.id), undefined);
		assert.equal(piEngineForSpec({ provider: model.provider, id: model.id }).model, model);
		assert.equal(calculateCost(model, nativeUsage(1_000)).total, 0);
		assert.equal(callCost(saved(nativeUsage(1_000)), id), null);
		const usage = accumulateJobUsage(undefined, id, piUsageToStep(nativeUsage(1_000)));
		assert.equal(jobCost({ usage }), null);
	} finally {
		setAntigravityModels([]);
	}
});

test("job capture preserves individual tier sizes and one-hour writes; old tier aggregates are unknown", () => {
	const faux = createFauxCore({});
	const tieredModel = {
		...faux.getModel(),
		provider: "tiered-pricing-fixture",
		id: "tiered-v1",
		cost: {
			input: 3,
			output: 15,
			cacheRead: 0.3,
			cacheWrite: 3.75,
			tiers: [{ inputTokensAbove: 200_000, input: 6, output: 22.5, cacheRead: 0.6, cacheWrite: 7.5 }],
		},
	};
	piModels().setProvider(createProvider({
		id: tieredModel.provider,
		models: [tieredModel],
		auth: { apiKey: { name: "fixture", resolve: async () => ({ auth: {} }) } },
		api: { stream: faux.streamSimple, streamSimple: faux.streamSimple },
	}));
	try {
		const id = `${tieredModel.provider}:${tieredModel.id}`;
		const threshold = tieredModel.cost.tiers[0]!.inputTokensAbove;
		const first = nativeUsage(Math.ceil(threshold / 2));
		const second = nativeUsage(Math.ceil(threshold / 2));
		const total = accumulateJobUsage(accumulateJobUsage(undefined, id, piUsageToStep(first)), id, piUsageToStep(second));
		assert.equal(total.calls?.length, 2);
		assert.equal(total.cacheWrite1hTokens, 1000);
		assert.equal(total.lastStep?.cacheWrite1hTokens, 500);
		assert.equal(jobCost({ usage: total }), calculateCost(tieredModel, first).total + calculateCost(tieredModel, second).total);
		assert.equal(jobCost({ usage: { ...total, calls: undefined } }), null);
		const legacyOne = { ...total, ...saved(first), calls: undefined, steps: 1 };
		assert.equal(jobCost({ usage: legacyOne }), calculateCost(tieredModel, first).total);
		const resumedLegacy = accumulateJobUsage({ ...total, calls: undefined }, id, piUsageToStep(first));
		assert.equal(resumedLegacy.calls, undefined, "never pretend the missing old calls were reconstructed");
	} finally {
		piModels().deleteProvider(tieredModel.provider);
	}
});
