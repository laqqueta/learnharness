import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { Type } from "typebox";
import { createFauxCore, fauxAssistantMessage, fauxText, fauxToolCall, normalizeContext, type SimpleStreamOptions } from "@earendil-works/pi-ai";
import { APP_IDENTITY, piEngineForSpec, type PiEngine } from "../src/agent/models.ts";
import { createPluginWorkerService } from "../src/agent/plugin-workers.ts";
import { createProberAgent, createTeacherAgent, createPracticeAgent, type AgentBuildOptions } from "../src/agent/teacher-agent.ts";
import { streamSideAnswer } from "../src/agent/side-chat.ts";
import { runSubagent } from "../src/agent/subagents/pi-run.ts";
import { healToolRecord } from "../src/agent/tools/heal.ts";
import type { ModelCatalogResponse } from "../src/core/contracts/models.ts";
import { createPluginInference } from "../src/server/plugin-inference.ts";
import { createPluginTaskRecordStore } from "../src/store/plugin-task-records.ts";
import metadata from "../package.json" with { type: "json" };

const deepseekIds = ["deepseek-flash", "deepseek-v4-pro"] as const;

const factories = [
	(opts: AgentBuildOptions) => createProberAgent({ chatId: opts.chatId, searchAvailable: () => false } as never, opts),
	(opts: AgentBuildOptions) => createTeacherAgent(undefined, opts),
	(opts: AgentBuildOptions) => createPracticeAgent({} as never, opts),
];

function recordingEngine() {
	const faux = createFauxCore({});
	faux.setResponses([fauxAssistantMessage([fauxToolCall("again", {}, { id: "call_0" })], { stopReason: "toolUse" }), { ...fauxAssistantMessage([fauxText("done")]), durationMs: 42 }]);
	const requests: SimpleStreamOptions[] = [];
	const engine: PiEngine = { model: faux.getModel(), streamFn: (model, context, options) => {
		requests.push(options ?? {});
		return faux.streamSimple(model, context, options);
	} };
	return { engine, requests };
}
const again = { name: "again", label: "again", description: "Continue", parameters: Type.Object({}), execute: async () => ({ content: [{ type: "text" as const, text: "ok" }], details: {} }) };

function nativeCatalogFor(model: { provider: string; id: string }): ModelCatalogResponse {
	return {
		models: [{ ...model, name: "Fixture", reasoning: true, input: ["text"], supportedLevels: ["off", "high"], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 8192, maxTokens: 1024 }],
		providers: [{ id: model.provider, envVar: "FIXTURE_KEY", keyPresent: true }],
		defaults: { model },
		rolePins: { researcher: null, demoBuilder: null, visualMaker: null, extractor: null, auditor: null, sideQuestion: null },
		slots: { strong: null, cheap: null, vision: null },
	};
}

// Whole-process replacement isolates native auth/profile discovery; fetch never
// delegates. No real credentials, .env, OAuth accounts, or model inference.
async function closed<T>(run: () => Promise<T>): Promise<T> {
	const env = process.env;
	const fetch = globalThis.fetch;
	process.env = { NODE_ENV: "test", HOME: "/nonexistent/session-identity", DEEPSEEK_API_KEY: "dummy-deepseek" };
	globalThis.fetch = async () => { throw new Error("CLOSED: unexpected fetch"); };
	try { return await run(); } finally { process.env = env; globalThis.fetch = fetch; }
}

describe("native app and conversation identity", { concurrency: false }, () => {
	it("shares one deeply frozen metadata-derived identity, without mutable conversation state", () => {
		assert.deepEqual(APP_IDENTITY, { userAgent: { custom: `learnharness/${metadata.version}` }, attribution: { name: metadata.name, url: metadata.homepage } });
		for (const value of [APP_IDENTITY, APP_IDENTITY.userAgent, APP_IDENTITY.attribution]) assert.ok(Object.isFrozen(value));
		assert.ok(!Object.hasOwn(APP_IDENTITY, "sessionId"));
	});

	it("reconstructed prober/teacher/practice Agents reuse the exact chat id across tool rounds", async () => {
		for (const chatId of ["chat_exact_native_123", "chat_independent_456"]) {
			for (const factory of factories) {
				const { engine, requests } = recordingEngine();
				const agent = factory({ engine, chatId, tools: { again } });
				assert.equal(agent.identity, APP_IDENTITY);
				assert.equal(agent.sessionId, chatId);
				await agent.prompt("offline");
				assert.equal(requests.length, 2);
				for (const options of requests) {
					assert.equal(options.sessionId, chatId);
					assert.deepEqual(options.identity, APP_IDENTITY);
					assert.ok(options.signal instanceof AbortSignal);
					assert.equal(options.apiKey, undefined);
				}
			}
		}
	});

	it("separate extractor/auditor/compaction invocations own distinct stable unsaved conversations", async () => {
		const ids = new Set<unknown>();
		// Compaction uses the shared runner with the researcher role.
		for (const role of ["extractor", "auditor", "researcher"] as const) {
			const { engine, requests } = recordingEngine();
			let usage = 0;
			const result = await runSubagent([again], { role, engine, chatId: "chat_shared_debug_only", systemPrompt: "offline", prompt: "offline", maxTurns: 3, onUsage: () => usage++ });
			assert.equal(requests.length, 2);
			assert.equal(usage, 2);
			const id = requests[0]!.sessionId;
			assert.match(id ?? "", /^[0-9a-f-]{36}$/);
			assert.notEqual(id, "chat_shared_debug_only");
			assert.ok(!ids.has(id));
			ids.add(id);
			for (const options of requests) { assert.equal(options.sessionId, id); assert.deepEqual(options.identity, APP_IDENTITY); }
			assert.ok(result.newMessages.some((m) => m.role === "toolResult" && typeof m.durationMs === "number"), "new native tool duration fields are preserved");
			assert.ok(result.newMessages.some((m) => m.role === "assistant" && typeof m.durationMs === "number"), "new native assistant duration fields are preserved");
		}
	});

	for (const id of deepseekIds) {
		it(`complete native deepseek/${id} foreground serialization carries app identity`, async () => closed(async () => {
			const engine = piEngineForSpec({ provider: "deepseek", id, thinkingLevel: "off" });
			const requests: Request[] = [];
			globalThis.fetch = async (input, init) => { const request = new Request(input, init); requests.push(request); await request.text(); return new Response('{"error":{"message":"closed fixture"}}', { status: 400, headers: { "content-type": "application/json" } }); };
			for (const factory of factories) await factory({ engine, chatId: "chat_wire_exact", tools: {} }).prompt("offline");
			assert.equal(requests.length, 3);
			for (const request of requests) {
				assert.equal(new URL(request.url).origin, "https://api.deepseek.com");
				assert.equal(new URL(request.url).pathname, "/chat/completions");
				assert.equal(request.headers.get("user-agent"), `learnharness/${metadata.version}`);
				assert.equal(request.headers.get("authorization"), "Bearer dummy-deepseek");
			}
		}));
	}

	it("side questions preserve native chat session id and cache retention through engine dispatch", async () => closed(async () => {
		for (const cacheRetention of [undefined, "none"] as const) {
			const base = piEngineForSpec({ provider: "deepseek", id: "deepseek-flash", thinkingLevel: "off" }, () => cacheRetention);
			const seen: SimpleStreamOptions[] = [];
			const engine: PiEngine = {
				...base,
				streamFn: (model, context, options) => {
					seen.push(options ?? {});
					return base.streamFn(model, context, options);
				},
			};
			const requests: Request[] = [];
			globalThis.fetch = async (input, init) => { const request = new Request(input, init); requests.push(request); await request.text(); return Response.json({ error: { message: "closed fixture" } }, { status: 400 }); };
			const result = await streamSideAnswer({ engine, instructions: "Offline", turns: [{ role: "user", text: "Why this step?" }], chatId: "chat_wire_side" });
			assert.equal(result.outcome, "error");
			assert.equal(requests.length, 1);
			assert.equal(seen[0]?.sessionId, "chat_wire_side");
			assert.equal(requests[0]!.headers.get("user-agent"), `learnharness/${metadata.version}`);
		}
	}));

	it("one-shot routing identity stays stable across a native transport retry", async () => closed(async () => {
		const directory = mkdtempSync(path.join(tmpdir(), "lh-plugin-oneshot-retry-"));
		const controller = new AbortController();
		try {
			const pin = { provider: "deepseek", id: "deepseek-flash", thinkingLevel: "off" as const };
			const sessionIds: (string | undefined)[] = [];
			const adapter = createPluginInference({ signal: controller.signal, dataDirectory: directory }, {
				catalog: () => nativeCatalogFor(pin), providerKeyPresent: () => true,
				engineForSpec: (spec) => {
					const base = piEngineForSpec(spec);
					return { ...base, streamFn: (m, c, o) => { sessionIds.push(o?.sessionId); return base.streamFn(m, c, o); } };
				},
			});
			let attempts = 0;
			globalThis.fetch = async (input, init) => {
				const request = new Request(input, init); await request.text();
				attempts++;
				return Response.json({ error: { message: "closed fixture" } }, { status: attempts === 1 ? 503 : 400, headers: { "retry-after-ms": "0" } });
			};
			await adapter.inference.complete({ model: pin, purpose: "user", context: { messages: [{ role: "user", content: "Offline", timestamp: 1 }] }, options: { maxRetries: 1 } });
			assert.equal(attempts, 2);
			assert.equal(sessionIds.length, 1);
			assert.match(sessionIds[0] ?? "", /^[0-9a-f-]{36}$/);
		} finally { controller.abort(); rmSync(directory, { recursive: true, force: true }); }
	}));

	it("SDK native header precedence remains untouched", async () => closed(async () => {
		const engine = piEngineForSpec({ provider: "deepseek", id: "deepseek-flash", thinkingLevel: "off" });
		let headers = new Headers();
		globalThis.fetch = async (input, init) => { const request = new Request(input, init); headers = request.headers; await request.text(); return new Response("{}", { status: 400, headers: { "content-type": "application/json" } }); };
		await engine.streamFn(engine.model, normalizeContext({ messages: [{ role: "user", content: "offline", timestamp: 1 }] }), { sessionId: "chat_cache_off", cacheRetention: "none", headers: { "user-agent": "explicit-sdk-override" } }).result();
		assert.equal(headers.get("user-agent"), "explicit-sdk-override");
	}));

	it("completed malformed native JSON stays rejected despite app prepareArguments healing", async () => closed(async () => {
		const engine = piEngineForSpec({ provider: "deepseek", id: "deepseek-flash", thinkingLevel: "off" });
		const malformed = '{"value":';
		globalThis.fetch = async () => new Response(`data: ${JSON.stringify({ id: "offline", choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: "call_bad", type: "function", function: { name: "check", arguments: malformed } }] }, finish_reason: null }] })}\n\ndata: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] })}\n\ndata: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
		let executed = 0;
		let prepared = 0;
		const tools = healToolRecord({ check: { name: "check", label: "check", description: "check", parameters: Type.Object({ value: Type.Optional(Type.String()) }), execute: async () => { executed++; return { content: [], details: {} }; } } });
		const heal = tools.check!.prepareArguments!;
		tools.check!.prepareArguments = (args) => { prepared++; return heal(args); };
		const result = await runSubagent(Object.values(tools), { role: "extractor", engine, systemPrompt: "offline", prompt: "offline", maxTurns: 1 });
		const assistant = result.newMessages.find((m) => m.role === "assistant");
		assert.ok(assistant?.role === "assistant");
		const call = assistant.content.find((c) => c.type === "toolCall");
		assert.ok(call?.type === "toolCall" && call.argumentsError);
		assert.equal(executed, 0);
		assert.equal(prepared, 1, "SDK prepares arguments but preserves argumentsError for native validation");
		assert.ok(result.newMessages.some((m) => m.role === "toolResult" && m.isError));
	}));

	for (const [id, thinkingLevel, cacheRetention] of [
		["deepseek-flash", "off", undefined],
		["deepseek-v4-pro", "high", "none"],
	] as const) it(`plugin workers keep isolated ${id} sessions across tool rounds (cache ${cacheRetention ?? "default"})`, async () => closed(async () => {
		const directory = mkdtempSync(path.join(tmpdir(), "lh-plugin-worker-session-"));
		const signal = new AbortController();
		const pin = { provider: "deepseek", id, thinkingLevel };
		const catalog = nativeCatalogFor(pin);
		const seenSessions: (string | undefined)[] = [];
		const adapter = createPluginInference({ signal: signal.signal, dataDirectory: directory }, {
			catalog: () => catalog,
			providerKeyPresent: () => true,
			engineForSpec: (spec) => {
				const base = piEngineForSpec(spec);
				return { ...base, streamFn: (m, c, o) => { seenSessions.push(o?.sessionId); return base.streamFn(m, c, o); } };
			},
		});
		const service = createPluginWorkerService({
			store: createPluginTaskRecordStore(path.join(directory, "tasks")),
			engineFor: adapter.engineFor,
			signal: signal.signal,
		});
		try {
			service.register({
				id: "generate-cues-v1",
				instructions: "offline",
				resultSchema: Type.Object({ ok: Type.Literal(true) }),
				tools: () => [{ name: "lookup", label: "lookup", description: "Look up a fact", parameters: Type.Object({}), execute: async () => ({ content: [{ type: "text", text: "noted" }], details: {} }) }],
			});
			const requests: Request[] = [];
			globalThis.fetch = async (input, init) => {
				const request = new Request(input, init);
				requests.push(request);
				await request.text();
				const round = (requests.length - 1) % 2;
				const call = round === 0 ? { name: "lookup", arguments: {} } : { name: "submit_result", arguments: { result: { ok: true } } };
				const events = [
					{ id: `chatcmpl_offline_${round}`, object: "chat.completion.chunk", created: 1, model: pin.id, choices: [{ index: 0, delta: { role: "assistant", tool_calls: [{ index: 0, id: `call_${round}`, type: "function", function: { name: call.name, arguments: JSON.stringify(call.arguments) } }] }, finish_reason: null }] },
					{ choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }], usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 } },
				];
				return new Response(`${events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("")}data: [DONE]\n\n`, { status: 200, headers: { "content-type": "text/event-stream" } });
			};
			const sessions = new Set<string>();
			for (let chunk = 0; chunk < 2; chunk++) {
				const started = service.start("generate-cues-v1", { requestId: `flashcard-chunk-${chunk}`, input: { nodes: ["n1"] }, prompt: "Generate one cue", model: pin, purpose: "user", maxTurns: 4, options: { cacheRetention } });
				const outcome = await service.wait(started.id);
				assert.equal(outcome.status, "succeeded", JSON.stringify(outcome));
				assert.equal(requests.length, (chunk + 1) * 2);
				const session = seenSessions[chunk * 2];
				assert.match(session ?? "", /^[0-9a-f-]{36}$/);
				assert.equal(seenSessions[chunk * 2 + 1], session);
				assert(!sessions.has(session!), "different tasks cannot share a provider session");
				sessions.add(session!);
			}
			for (const request of requests) {
				assert.equal(new URL(request.url).origin, "https://api.deepseek.com");
				assert.equal(new URL(request.url).pathname, "/chat/completions");
				assert.equal(request.headers.get("user-agent"), `learnharness/${metadata.version}`);
			}
		} finally {
			await service.dispose().catch(() => {});
			signal.abort();
			rmSync(directory, { recursive: true, force: true });
		}
	}));

	it("managed deepseek requests preserve native session identity and app user-agent", async () => closed(async () => {
		const directory = mkdtempSync(path.join(tmpdir(), "lh-plugin-native-session-"));
		const controller = new AbortController();
		try {
			const pin = { provider: "deepseek", id: "deepseek-flash", thinkingLevel: "off" as const };
			const adapter = createPluginInference({ signal: controller.signal, dataDirectory: directory }, {
				catalog: () => nativeCatalogFor(pin), providerKeyPresent: () => true, engineForSpec: spec => piEngineForSpec(spec),
			});
			const engine = await adapter.engineFor(pin, "user");
			let sessionId: string | undefined;
			const requests: { headers: Headers }[] = [];
			globalThis.fetch = async (input, init) => {
				const request = new Request(input, init);
				requests.push({ headers: request.headers });
				await request.text();
				return new Response('{"error":{"message":"closed fixture"}}', { status: 400, headers: { "content-type": "application/json" } });
			};
			await assert.rejects(runSubagent([], {
				engine: { ...engine, streamFn: (model, context, options) => { sessionId = options?.sessionId; return engine.streamFn(model, context, options); } },
				systemPrompt: "Offline", prompt: "Offline", maxTurns: 1,
			}), /closed fixture/);
			assert.match(sessionId ?? "", /^[0-9a-f-]{36}$/);
			assert.equal(requests.length, 1);
			assert.equal(requests[0]!.headers.get("user-agent"), `learnharness/${metadata.version}`);
		} finally {
			controller.abort();
			rmSync(directory, { recursive: true, force: true });
		}
	}));
});
