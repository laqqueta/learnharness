/**
 * OFFLINE provider runtime initialization gate (no generation, no network, no subprocess spawns).
 * Verifies inside the curated .next/standalone payload:
 *   1) DeepSeek Pi provider (`deepseekProvider()` / `openai-completions`) resolves strictly
 *      inside standalone and reaches `onPayload` before any network dispatch.
 *   2) Antigravity ACP runtime bundles & `@earendil-works/pi-agent-core` resolve cleanly
 *      inside standalone while retired provider API routes are absent.
 *
 * node scripts/smoke-provider-runtime.mjs [--standalone <dir>] [--runtime <Node/Electron>]
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { createRequire, registerHooks, syncBuiltinESMExports } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { formatProbeError, probeEnv } from "./smoke-demo-runtime.mjs";

export function verifyProviderRuntime(standalone, runtime = process.execPath) {
	const home = fs.mkdtempSync(path.join(os.tmpdir(), "lh-provider-runtime-"));
	try {
		fs.writeFileSync(path.join(home, "auth.json"), "{}\n", { mode: 0o600 });
		const result = spawnSync(runtime, [fileURLToPath(import.meta.url), "--probe", path.resolve(standalone)], {
			cwd: home,
			env: { ...probeEnv(process.env, home), ELECTRON_RUN_AS_NODE: "1" },
			encoding: "utf8", timeout: 30_000, maxBuffer: 128 * 1024,
		});
		if (result.status !== 0 || result.error) {
			throw new Error(`provider runtime probe failed (${result.error?.message ?? result.status}):\n${result.stdout ?? ""}${result.stderr ?? ""}`);
		}
		assert.match(result.stdout, /DeepSeek \+ Antigravity standalone initialization passed/, "probe exited without success marker");
		process.stdout.write(result.stdout);
	} finally { fs.rmSync(home, { recursive: true, force: true }); }
}

// Dedicated child only: forbid all network and subprocess spawn attempts.
// Count attempts as well so a swallowed guard error still fails the gate.
function closeNetworkAndSpawns() {
	let networkAttempts = 0;
	let spawnAttempts = 0;
	const denyNetwork = () => { networkAttempts++; throw new Error("OFFLINE provider gate: network forbidden"); };
	const denySpawn = () => { spawnAttempts++; throw new Error("OFFLINE provider gate: subprocess spawn forbidden"); };
	globalThis.fetch = denyNetwork;
	globalThis.WebSocket = class { constructor() { denyNetwork(); } };
	const require = createRequire(import.meta.url);
	for (const [name, methods] of [
		["http", ["request", "get"]], ["https", ["request", "get"]],
		["net", ["connect", "createConnection"]], ["tls", ["connect"]],
		["dgram", ["createSocket"]],
		["dns", ["lookup", "resolve", "resolve4", "resolve6", "resolveAny", "reverse"]],
		["dns/promises", ["lookup", "resolve", "resolve4", "resolve6", "resolveAny", "reverse"]],
	]) {
		const mod = require(`node:${name}`);
		for (const method of methods) mod[method] = denyNetwork;
	}
	require("node:net").Socket.prototype.connect = denyNetwork;
	const childProcess = require("node:child_process");
	for (const method of ["spawn", "spawnSync", "exec", "execSync", "execFile", "execFileSync", "fork"]) {
		childProcess[method] = denySpawn;
	}
	syncBuiltinESMExports();
	return () => {
		assert.equal(networkAttempts, 0, "provider runtime attempted network access");
		assert.equal(spawnAttempts, 0, "provider runtime attempted subprocess spawn");
	};
}

async function probe(standalone) {
	const assertOffline = closeNetworkAndSpawns();
	const root = fs.realpathSync(standalone);
	const inside = (file) => {
		const relative = path.relative(root, fs.realpathSync(file));
		assert.ok(relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative),
			`dependency escaped standalone payload: ${file}`);
	};
	const loaded = new Set();
	const hooks = registerHooks({
		resolve(specifier, context, nextResolve) {
			const result = nextResolve(specifier, context);
			if (result.url.startsWith("file:")) {
				inside(fileURLToPath(result.url));
				loaded.add(fileURLToPath(result.url));
			} else assert.ok(result.url.startsWith("node:"), `unexpected dependency URL: ${result.url}`);
			return result;
		},
	});
	try {
		// 1) DeepSeek Pi provider strictly inside standalone.
		const entry = pathToFileURL(path.join(root, "node_modules/@earendil-works/pi-ai/dist/index.js"));
		const { createModels } = await import(entry.href);
		const openaiCompletions = await import(new URL("api/openai-completions.js", entry).href);
		assert.equal(typeof openaiCompletions.streamSimple, "function", "openai-completions native implementation missing");

		const { deepseekProvider } = await import(new URL("providers/deepseek.js", entry).href);
		const provider = deepseekProvider();
		const models = createModels();
		models.setProvider(provider);
		assert.deepEqual(models.getProviders().map((p) => p.id), ["deepseek"], "expected deepseek as sole registered Pi provider");

		const model = provider.getModels().find((candidate) => candidate.api === "openai-completions");
		assert.ok(model, "deepseek: missing openai-completions catalog model");
		const sentinel = `LH_OFFLINE_ON_PAYLOAD_${randomUUID()}`;
		let reached = 0;
		const result = await models.streamSimple(
			model,
			{ messages: [{ role: "user", content: "Offline initialization only", timestamp: 0 }] },
			{
				apiKey: "dummy-offline-provider-gate-not-a-key",
				onPayload(payload, selected) {
					assert.equal(selected.api, "openai-completions");
					assert.equal(selected.provider, "deepseek");
					assert.ok(payload && typeof payload === "object");
					reached++;
					throw new Error(sentinel);
				},
			},
		).result();
		assert.equal(reached, 1, `deepseek: did not reach onPayload: ${result.errorMessage}`);
		assert.equal(result.stopReason, "error");
		assert.equal(result.errorMessage, sentinel, "deepseek: unexpected initialization error");
		assertOffline();
		console.log(`[smoke-provider-runtime] deepseek: openai-completions adapter reached onPayload (${provider.getModels().length} models)`);

		// 2) Antigravity ACP runtime dependencies & standalone route bundles.
		const agentCoreEntry = pathToFileURL(path.join(root, "node_modules/@earendil-works/pi-agent-core/dist/index.js"));
		const agentCore = await import(agentCoreEntry.href);
		assert.equal(typeof agentCore.Agent, "function", "pi-agent-core Agent missing in standalone");

		const apiRoot = path.join(root, ".next/server/app/api");
		for (const requiredRoute of ["antigravity/route.js", "models/route.js", "keys/route.js"]) {
			const routeFile = path.join(apiRoot, requiredRoute);
			assert.ok(fs.statSync(routeFile, { throwIfNoEntry: false })?.isFile(), `standalone route missing: api/${requiredRoute}`);
		}
		for (const retiredRoute of ["claude-code", "custom-provider", "subscriptions"]) {
			assert.equal(fs.existsSync(path.join(apiRoot, retiredRoute)), false, `retired route still present in standalone: api/${retiredRoute}`);
		}
		// Verify Antigravity ACP runtime & route chunks exist inside standalone without spawning agy.
		const chunksDir = path.join(root, ".next/server/chunks");
		const serverBundles = [
			path.join(apiRoot, "antigravity/route.js"),
			...fs.readdirSync(chunksDir).filter((name) => name.endsWith(".js")).map((name) => path.join(chunksDir, name)),
		];
		let hasAntigravityAcp = false;
		let hasAntigravityRouteHeader = false;
		for (const file of serverBundles) {
			const content = fs.readFileSync(file, "utf8");
			if (content.includes("antigravity-acp")) hasAntigravityAcp = true;
			if (content.includes("x-learnharness-antigravity")) hasAntigravityRouteHeader = true;
			if (hasAntigravityAcp && hasAntigravityRouteHeader) break;
		}
		assert.ok(hasAntigravityAcp, "Antigravity ACP runtime chunk missing from standalone server bundle");
		assert.ok(hasAntigravityRouteHeader, "Antigravity route CSRF guard missing from standalone server bundle");
		assertOffline();

		console.log(`[smoke-provider-runtime] DeepSeek + Antigravity standalone initialization passed; ${loaded.size} modules confined to ${root}; zero network or spawn attempts`);
	} finally { hooks.deregister(); }
}

async function main() {
	const args = process.argv.slice(2);
	if (args[0] === "--probe") return probe(args[1]);
	const value = (name, fallback) => {
		const index = args.indexOf(name);
		if (index < 0) return fallback;
		assert.ok(args[index + 1] && !args[index + 1].startsWith("--"), `${name} requires a path`);
		return path.resolve(args[index + 1]);
	};
	verifyProviderRuntime(value("--standalone", path.resolve(import.meta.dirname, "../.next/standalone")), value("--runtime", process.execPath));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	main().catch((error) => { console.error(`[smoke-provider-runtime] FAIL: ${formatProbeError(error)}`); process.exitCode = 1; });
}
