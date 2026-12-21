import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import type { Agent, AgentEvent, AgentMessage } from "@earendil-works/pi-agent-core";

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "lh-p2-closure-test-"));
process.env.LH_DATA_DIR = TMP_DIR;

const {
	buildProbeHandoffSteer,
	buildSubagentSteer,
	createMissionState,
	extractHarnessClassName,
	extractJavaTypeDeclarations,
	MISSION_DURATION_15_MIN_MS,
	newUserSteer,
	validateJavaVerificationRequest,
} = await import("../src/core/index.ts");
const {
	createChat,
	createSupervisorGate,
	deliverJobResult,
	detectLinuxIsolation,
	discardChatDeliveries,
	getLinuxIsolationProbeStats,
	handleChatInput,
	masteryService,
	missionStore,
	registerLiveAgent,
	resetLinuxIsolationCache,
	resolveJavaToolchain,
	runJavaVerification,
	runPiTurn,
	setTurnRunner,
	stores,
	unregisterLiveAgent,
	writeSettingsRecord,
} = await import("../src/server/index.ts");
const { createPluginLearningData } = await import("../src/server/plugin-learning.ts");
const { POST: steerPost } = await import("../app/api/chats/[id]/steer/route.ts");
const { POST: verifyJavaPost } = await import("../app/api/verify/java/route.ts");

const RAW_NPE_TRACE = [
	'Exception in thread "main" java.lang.NullPointerException: Cannot invoke "String.length()" because "ref" is null',
	"\tat Main.main(Main.java:4)",
].join("\n");

const RAW_AIOOBE_TRACE = [
	'Exception in thread "main" java.lang.ArrayIndexOutOfBoundsException: Index 5 out of bounds for length 5',
	"\tat Main.scan(Main.java:12)",
	"\tat Main.main(Main.java:5)",
].join("\n");

function jsonReq(url: string, body: unknown): Request {
	return new Request(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

async function collectSseEvents(stream: ReadableStream<Uint8Array>): Promise<Array<Record<string, unknown>>> {
	const raw = await new Response(stream).text();
	const events: Array<Record<string, unknown>> = [];
	for (const frame of raw.split("\n\n")) {
		if (!frame.startsWith("data: ")) continue;
		const payload = frame.slice(6).trim();
		if (payload === "[DONE]") continue;
		events.push(JSON.parse(payload) as Record<string, unknown>);
	}
	return events;
}

describe("P2 Closure — Adversarial Negative & Distinguishing Fixtures (5/5)", () => {
	after(() => {
		fs.rmSync(TMP_DIR, { recursive: true, force: true });
	});

	it("P2 #1: PluginLearningData JSDoc, runtime mastery bridge injection, and docs/plugin-api/plugins.md stay aligned", () => {
		const readOnly = createPluginLearningData({
			directory: TMP_DIR,
			chatStore: stores.chatStore,
			graphStore: stores.graphStore,
			isBusy: () => false,
			isCompacting: () => false,
			readMetadata: () => null,
		});
		assert.equal("mastery" in readOnly, false, "omitting deps.mastery must preserve read-only key surface");

		const withBridge = createPluginLearningData({
			directory: TMP_DIR,
			chatStore: stores.chatStore,
			graphStore: stores.graphStore,
			isBusy: () => false,
			isCompacting: () => false,
			readMetadata: () => null,
			mastery: masteryService.createFlashcardsBridge(),
		});
		assert.ok(withBridge.mastery, "supplying deps.mastery must expose writable mastery bridge");
		const writeRes = withBridge.mastery!.recordReview({
			conceptId: "p2_bridge_probe",
			rating: 3,
			requestId: "req_p2_bridge_1",
			label: "Bridge Probe",
			nowMs: Date.UTC(2026, 11, 21, 10, 0, 0),
		});
		assert.equal(writeRes.applied, true);
		assert.ok(withBridge.mastery!.getRecord("p2_bridge_probe"));

		const pluginLearningSrc = fs.readFileSync(path.resolve("src/server/plugin-learning.ts"), "utf-8");
		assert.match(pluginLearningSrc, /writable single-writer/i);
		const apiDoc = fs.readFileSync(path.resolve("docs/plugin-api/plugins.md"), "utf-8");
		assert.match(apiDoc, /writable single-writer mastery bridge/i);
	});

	it("P2 #2: Java lexical scanner strips comments/strings/text-blocks and rejects colliding class/interface/enum/record/@interface declarations", async () => {
		// Text block with escaped quotes, line/block comments, char literal '"', and class literal Target.class MUST NOT false-positive
		const safeHarness = [
			"/* class Target {} */",
			"// record Target(int x) {}",
			"public class SafeHarness {",
			"  char quote = '\"';",
			"  Class<?> cls = Target.class;",
			"  int record = 1;",
			'  String doc = """',
			'    \\"\\"\\" still inside text block',
			"    public class Target {}",
			"    record Target(int a) {}",
			'    """;',
			"  public static void main(String[] args) {}",
			"}",
		].join("\n");
		assert.equal(extractHarnessClassName(safeHarness), "SafeHarness");
		const safeDecls = extractJavaTypeDeclarations(safeHarness);
		assert.deepEqual(
			safeDecls.map((d) => `${d.kind}:${d.name}:${d.isPublic}:${d.depth}`),
			["class:SafeHarness:true:0"],
		);
		const validRes = validateJavaVerificationRequest({
			attemptId: "att_safe_textblock",
			action: "junit_or_assert",
			className: "Target",
			learnerSource: "public class Target {}",
			harnessSource: safeHarness,
		});
		assert.equal(validRes.ok, true);

		// Escaped backslash immediately before closing """ MUST close text block so a real declaration after it is detected
		const escapedSlashBeforeClose = [
			"public class OuterHarness {",
			'  String s = """',
			"    trailing slash\\\\\"\"\";",
			"}",
			"record Target(int x) {}",
		].join("\n");
		const escapedRes = validateJavaVerificationRequest({
			attemptId: "att_escaped_slash_textblock",
			action: "junit_or_assert",
			className: "Target",
			learnerSource: "public class Target {}",
			harnessSource: escapedSlashBeforeClose,
		});
		assert.equal(escapedRes.ok, false);
		if (!escapedRes.ok) {
			assert.equal(escapedRes.status, 400);
			assert.match(escapedRes.error, /record "Target" collides/);
		}

		// Secondary colliding declarations across all 5 Java type kinds MUST return 400 pre-spawn
		const collidingSnippets: Array<{ label: string; snippet: string }> = [
			{
				label: "secondary class",
				snippet: 'public class MainHarness { String s = """\nclass FakeHarness {}\n"""; }\nclass Target {}',
			},
			{
				label: "record",
				snippet: 'public class MainHarness { String s = """\nclass FakeHarness {}\n"""; }\nrecord Target(int n) {}',
			},
			{
				label: "generic record",
				snippet: "public class MainHarness {}\nrecord Target<T>(T value) {}",
			},
			{
				label: "enum",
				snippet: "public class MainHarness {}\nenum Target { ONE, TWO }",
			},
			{
				label: "interface",
				snippet: "public class MainHarness {}\ninterface Target { int run(); }",
			},
			{
				label: "@interface",
				snippet: "public class MainHarness {}\n@interface Target { String value(); }",
			},
		];

		for (const { label, snippet } of collidingSnippets) {
			const res = await verifyJavaPost(
				jsonReq("http://test/api/verify/java", {
					attemptId: `att_collide_${label.replace(/\W+/g, "_")}`,
					action: "junit_or_assert",
					className: "Target",
					learnerSource: "public class Target {}",
					harnessSource: snippet,
				}),
			);
			assert.equal(res.status, 400, `Expected 400 collision for ${label}`);
			const payload = (await res.json()) as { error: string };
			assert.match(payload.error, /collides with learner className "Target"/, `Missing collision detail for ${label}`);
		}

		// JLS §3.3 Unicode escape obfuscation MUST be decoded pre-lexing (while even backslashes remain literal)
		for (const [label, snippet] of [
			["unicode class ident", "public class MainHarness {}\nclass \\u0054arget {}"],
			["unicode keyword", "public class MainHarness {}\n\\u0063lass Target {}"],
			["multi-u escape", "public class MainHarness {}\nrecord \\uu0054arget(int x) {}"],
		] as const) {
			const uniRes = validateJavaVerificationRequest({
				attemptId: `att_uni_${label.replace(/\W+/g, "_")}`,
				action: "junit_or_assert",
				className: "Target",
				learnerSource: "public class Target {}",
				harnessSource: snippet,
			});
			assert.equal(uniRes.ok, false, `Expected 400 collision for ${label}`);
			if (!uniRes.ok) {
				assert.equal(uniRes.status, 400);
				assert.match(uniRes.error, /collides with learner className "Target"/);
			}
		}

		// Invalid declared type name violating JAVA_CLASS_NAME_RE MUST also return 400
		const badNameRes = validateJavaVerificationRequest({
			attemptId: "att_bad_decl_name",
			action: "junit_or_assert",
			className: "Target",
			learnerSource: "public class Target {}",
			harnessSource: "public class MainHarness {}\nrecord bad_lower(int x) {}",
		});
		assert.equal(badNameRes.ok, false);
		if (!badNameRes.ok) {
			assert.equal(badNameRes.status, 400);
			assert.match(badNameRes.error, /Invalid harness record name "bad_lower"/);
		}
	});

	it("P2 #3a: java-runner enforces strict Step-2 remaining timeout budget (no 250ms overshoot) and passes -proc:none to real javac", async () => {
		// 1. Strict Step-2 remaining budget: if elapsed >= timeoutMs before Step 2, return timeout immediately without spawning java
		const budgetRes = await runJavaVerification(
			{
				attemptId: "att_step2_budget",
				action: "compile_and_run",
				className: "Step2BudgetProbe",
				timeoutMs: 2500,
				learnerSource: [
					"public class Step2BudgetProbe {",
					"  public static void main(String[] args) {",
					'    System.out.println("STEP2_MUST_NOT_RUN");',
					"  }",
					"}",
				].join("\n"),
			},
			{
				onWorkspaceCreated: () => {
					const end = Date.now() + 2600;
					while (Date.now() < end) {
						// Consume wall-clock budget before Step 1 completes so Step 2 sees remainingTimeoutMs <= 0.
					}
				},
			},
		);
		assert.equal(budgetRes.status, "timeout", `Expected timeout when budget exhausted before Step 2; got ${budgetRes.status} stdout=${budgetRes.stdout}`);
		assert.equal(budgetRes.stdout.includes("STEP2_MUST_NOT_RUN"), false, "Step 2 java MUST NOT spawn once total timeout budget is exhausted");

		// 2. Real javac invocation receives -proc:none (transparent exec wrapper forwarding directly to real OpenJDK javac)
		const realToolchain = resolveJavaToolchain();
		assert.ok(realToolchain.javac && realToolchain.java && realToolchain.javap, "Host OpenJDK toolchain required");

		const spyDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-javac-spy-"));
		const argLogFile = path.join(spyDir, "javac-args.log");
		try {
			const spyJavac = path.join(spyDir, "javac");
			fs.writeFileSync(
				spyJavac,
				`#!/bin/sh\nprintf '%s\\n' "$@" > "${argLogFile}"\nexec "${realToolchain.javac}" "$@"\n`,
				{ mode: 0o755 },
			);
			fs.symlinkSync(realToolchain.java, path.join(spyDir, "java"));
			fs.symlinkSync(realToolchain.javap, path.join(spyDir, "javap"));

			const res = await runJavaVerification(
				{
					attemptId: "att_proc_none",
					action: "compile_and_run",
					className: "ProcNoneProbe",
					learnerSource: [
						"public class ProcNoneProbe {",
						"  public static void main(String[] args) {",
						'    System.out.println("PROC_NONE_OK");',
						"  }",
						"}",
					].join("\n"),
				},
				{
					pathEnv: spyDir,
					javaHome: "",
					bwrapBin: null,
					unshareBin: null,
				},
			);
			assert.equal(res.status, "passed", `Expected passed, stderr=${res.stderr}`);
			assert.equal(res.stdout.trim(), "PROC_NONE_OK");
			const loggedArgs = fs.readFileSync(argLogFile, "utf-8").split("\n").filter(Boolean);
			assert.equal(
				loggedArgs.includes("-proc:none"),
				true,
				`Expected javac args to include -proc:none; got ${JSON.stringify(loggedArgs)}`,
			);
		} finally {
			fs.rmSync(spyDir, { recursive: true, force: true });
		}
	});

	it("P2 #3b: detectLinuxIsolation memoizes default host probes while bypassing cache for custom options or probeEnv", () => {
		resetLinuxIsolationCache();
		assert.deepEqual(getLinuxIsolationProbeStats(), { defaultCached: false, probeRuns: 0 });

		const first = detectLinuxIsolation();
		assert.deepEqual(getLinuxIsolationProbeStats(), { defaultCached: true, probeRuns: 1 });

		// Mutating returned object MUST NOT mutate cached entry
		const originalTier = first.tier;
		first.tier = "process_hardened_only";

		const second = detectLinuxIsolation();
		const third = detectLinuxIsolation({}, undefined);
		assert.equal(second.tier, originalTier);
		assert.equal(third.tier, originalTier);
		assert.deepEqual(getLinuxIsolationProbeStats(), { defaultCached: true, probeRuns: 1 });

		// Custom options MUST bypass cache without overwriting default cache
		const degraded = detectLinuxIsolation({ bwrapBin: null, unshareBin: null });
		assert.equal(degraded.tier, "process_hardened_only");
		assert.ok(degraded.notice && degraded.notice.length > 0);
		assert.deepEqual(getLinuxIsolationProbeStats(), { defaultCached: true, probeRuns: 2 });

		// Custom probeEnv MUST bypass cache
		detectLinuxIsolation({}, { PATH: "/usr/bin:/bin", LANG: "C.UTF-8" });
		assert.deepEqual(getLinuxIsolationProbeStats(), { defaultCached: true, probeRuns: 3 });

		// Subsequent default call still hits intact default cache
		const afterCustom = detectLinuxIsolation();
		assert.equal(afterCustom.tier, originalTier);
		assert.deepEqual(getLinuxIsolationProbeStats(), { defaultCached: true, probeRuns: 3 });
	});

	it("P2 #4: learner steers enforce 409 synthesis_locked & 422 anti-crutch while server-originated job/probe wakes remain exempt", async () => {
		const prevKey = process.env.OPENROUTER_API_KEY;
		process.env.OPENROUTER_API_KEY ??= "test-key-p2-steer";
		writeSettingsRecord({
			version: 1,
			models: {
				strong: { provider: "openrouter", id: "z-ai/glm-5.3-flash" },
				medium: { provider: "openrouter", id: "z-ai/glm-5.3-flash" },
				weak: { provider: "openrouter", id: "z-ai/glm-5.3-flash" },
			},
		});

		const makeLiveAgent = () => {
			const steered: AgentMessage[] = [];
			const agent = {
				state: {
					model: { provider: "openrouter", id: "z-ai/glm-5.3-flash", input: ["text"] },
					messages: [] as AgentMessage[],
				},
				steer(msg: AgentMessage) {
					steered.push(msg);
				},
			} as unknown as Agent;
			return { agent, steered };
		};

		const writeExpiredMission = (chatId: string) => {
			const created = createMissionState({
				chatId,
				targetText: "Practice Java generics",
				durationMs: MISSION_DURATION_15_MIN_MS,
				nowMs: Date.now() - 20 * 60_000,
			});
			assert.equal(created.ok, true);
			if (created.ok) missionStore.write(created.state);
		};

		try {
			// A. POST /api/chats/[id]/steer blocked with 409 synthesis_locked under adhdMode: true
			const lockedChat = createChat("Steer synthesis locked");
			stores.chatStore.saveSettings(lockedChat.id, {
				adhdMode: true,
				model: { provider: "openrouter", id: "z-ai/glm-5.3-flash" },
			});
			writeExpiredMission(lockedChat.id);
			const lockedLive = makeLiveAgent();
			registerLiveAgent(lockedChat.id, lockedLive.agent);
			try {
				const res = await steerPost(
					jsonReq(`http://test/api/chats/${lockedChat.id}/steer`, {
						input: { type: "steer", id: "steer_locked_1", text: "keep explaining" },
					}),
					{ params: Promise.resolve({ id: lockedChat.id }) },
				);
				assert.equal(res.status, 409);
				const payload = (await res.json()) as { code: string; error: string };
				assert.equal(payload.code, "synthesis_locked");
				assert.equal(lockedLive.steered.length, 0, "locked learner steer must NOT reach live agent");
			} finally {
				unregisterLiveAgent(lockedChat.id);
				discardChatDeliveries(lockedChat.id);
			}

			// B. POST /api/chats/[id]/steer blocked with 422 anti_crutch_hypothesis_required on 2nd raw traceback (and allows with hypothesis)
			const traceChat = createChat("Steer anti-crutch");
			stores.chatStore.saveSettings(traceChat.id, {
				adhdMode: true,
				model: { provider: "openrouter", id: "z-ai/glm-5.3-flash" },
			});
			stores.chatStore.saveMessages(traceChat.id, [
				{
					id: "u_prior_trace",
					role: "user",
					content: [{ type: "text", text: RAW_NPE_TRACE }],
					timestamp: 1000,
				},
			]);
			const traceLive = makeLiveAgent();
			registerLiveAgent(traceChat.id, traceLive.agent);
			try {
				const blockedRes = await steerPost(
					jsonReq(`http://test/api/chats/${traceChat.id}/steer`, {
						input: { type: "steer", id: "steer_trace_2", text: RAW_AIOOBE_TRACE },
					}),
					{ params: Promise.resolve({ id: traceChat.id }) },
				);
				assert.equal(blockedRes.status, 422);
				const blockedPayload = (await blockedRes.json()) as { code: string; consecutiveDumps: number };
				assert.equal(blockedPayload.code, "anti_crutch_hypothesis_required");
				assert.equal(blockedPayload.consecutiveDumps, 2);
				assert.equal(traceLive.steered.length, 0, "blocked anti-crutch steer must NOT reach live agent");

				const allowedRes = await steerPost(
					jsonReq(`http://test/api/chats/${traceChat.id}/steer`, {
						input: {
							type: "steer",
							id: "steer_trace_with_hyp",
							text: `I think the loop ran <= length instead of < length.\n\n${RAW_AIOOBE_TRACE}`,
						},
					}),
					{ params: Promise.resolve({ id: traceChat.id }) },
				);
				assert.equal(allowedRes.status, 200);
				assert.equal(traceLive.steered.length, 1);
			} finally {
				unregisterLiveAgent(traceChat.id);
				discardChatDeliveries(traceChat.id);
			}

			// C. Back-to-back mid-turn learner steers before settlement catch 2nd raw traceback via queued userSteers
			const rapidChat = createChat("Rapid back-to-back steers");
			stores.chatStore.saveSettings(rapidChat.id, { adhdMode: true });
			const rapidLive = makeLiveAgent();
			registerLiveAgent(rapidChat.id, rapidLive.agent);
			try {
				const firstSteer = await steerPost(
					jsonReq(`http://test/api/chats/${rapidChat.id}/steer`, {
						input: { type: "steer", id: "steer_rapid_1", text: RAW_NPE_TRACE },
					}),
					{ params: Promise.resolve({ id: rapidChat.id }) },
				);
				assert.equal(firstSteer.status, 200);
				assert.equal(rapidLive.steered.length, 1);

				const secondSteer = await steerPost(
					jsonReq(`http://test/api/chats/${rapidChat.id}/steer`, {
						input: { type: "steer", id: "steer_rapid_2", text: RAW_AIOOBE_TRACE },
					}),
					{ params: Promise.resolve({ id: rapidChat.id }) },
				);
				assert.equal(secondSteer.status, 422);
				assert.equal(rapidLive.steered.length, 1, "2nd raw traceback mid-turn steer must be blocked");
			} finally {
				unregisterLiveAgent(rapidChat.id);
				discardChatDeliveries(rapidChat.id);
			}

			// D. adhdMode === false preserves default steer behavior even with expired mission & raw tracebacks
			const defaultChat = createChat("Default adhdMode false steer");
			stores.chatStore.saveMessages(defaultChat.id, [
				{ id: "u_def_1", role: "user", content: [{ type: "text", text: RAW_NPE_TRACE }], timestamp: 1000 },
			]);
			writeExpiredMission(defaultChat.id);
			const defaultLive = makeLiveAgent();
			registerLiveAgent(defaultChat.id, defaultLive.agent);
			try {
				const res = await steerPost(
					jsonReq(`http://test/api/chats/${defaultChat.id}/steer`, {
						input: { type: "steer", id: "steer_default_1", text: RAW_AIOOBE_TRACE },
					}),
					{ params: Promise.resolve({ id: defaultChat.id }) },
				);
				assert.equal(res.status, 200);
				assert.equal(defaultLive.steered.length, 1);
			} finally {
				unregisterLiveAgent(defaultChat.id);
				discardChatDeliveries(defaultChat.id);
			}

			// E. handleChatInput({ type: "steers" }) blocks learner role:"user" steers under adhdMode: true
			let learnerSteerAgentCalled = false;
			const learnerBlockedLocked = await handleChatInput(
				lockedChat.id,
				{ type: "steers", steers: [newUserSteer("sneak past synthesis lock", "u_sneak_1")] },
				() => {
					learnerSteerAgentCalled = true;
					throw new Error("must not build agent for blocked learner steer");
				},
			);
			assert.equal(learnerBlockedLocked.status, 409);
			assert.equal(learnerSteerAgentCalled, false);

			const learnerBlockedTrace = await handleChatInput(
				traceChat.id,
				{ type: "steers", steers: [newUserSteer(RAW_AIOOBE_TRACE, "u_sneak_2")] },
				() => {
					learnerSteerAgentCalled = true;
					throw new Error("must not build agent for blocked learner traceback steer");
				},
			);
			assert.equal(learnerBlockedTrace.status, 422);
			assert.equal(learnerSteerAgentCalled, false);

			// F. Server-originated job & probe-handoff wake steers via deliverJobResult STILL SUCCEED under adhdMode: true + synthesis_locked
			const wakeChat = createChat("Server wake exemption");
			stores.chatStore.saveSettings(wakeChat.id, {
				adhdMode: true,
				model: { provider: "openrouter", id: "z-ai/glm-5.3-flash" },
			});
			stores.chatStore.saveMessages(wakeChat.id, [
				{ id: "u_wake_trace", role: "user", content: [{ type: "text", text: RAW_NPE_TRACE }], timestamp: 1000 },
			]);
			writeExpiredMission(wakeChat.id);

			const wakeStatuses: number[] = [];
			let resolveWakeTurn!: () => void;
			const wakeTurnDone = new Promise<void>((resolve) => {
				resolveWakeTurn = resolve;
			});
			setTurnRunner(async (cid, input) => {
				const res = await handleChatInput(cid, input, (opts) => {
					const listeners: Array<(e: unknown) => void> = [];
					const state = {
						model: { provider: "openrouter", id: "z-ai/glm-5.3-flash", input: ["text"] },
						messages: [...(opts.messages ?? [])],
					};
					return {
						state,
						subscribe(fn: (e: unknown) => void) {
							listeners.push(fn);
							return () => {
								const idx = listeners.indexOf(fn);
								if (idx >= 0) listeners.splice(idx, 1);
							};
						},
						abort() {},
						async prompt() {},
						async continue() {
							const reply = {
								role: "assistant",
								content: [{ type: "text", text: "Research brief received.\n\nReady to resume after recall?" }],
								stopReason: "stop",
								timestamp: Date.now(),
							};
							state.messages.push(reply as never);
							for (const fn of [...listeners]) {
								fn({ type: "agent_start" });
								fn({ type: "message_end", message: reply });
								fn({ type: "agent_end", messages: [...state.messages] });
							}
						},
					} as unknown as ReturnType<NonNullable<Parameters<typeof handleChatInput>[2]>>;
				});
				wakeStatuses.push(res.status);
				await res.text();
				resolveWakeTurn();
				return res.status;
			});

			try {
				const jobRecord = stores.jobStore.createJob({
					kind: "research",
					chatId: wakeChat.id,
					toolCallId: "tc_wake_1",
				});
				stores.jobStore.updateJob(jobRecord.id, {
					status: "done",
					activity: "done",
					delivery: { kind: "result", status: "pending" },
					result: { brief: RAW_AIOOBE_TRACE, sources: [] },
				});
				const jobSteer = buildSubagentSteer(
					{ id: jobRecord.id, kind: "research", toolCallId: "tc_wake_1" },
					{ brief: RAW_AIOOBE_TRACE, sources: [] },
				);
				await Promise.all([deliverJobResult(jobSteer), wakeTurnDone]);
				assert.deepEqual(wakeStatuses, [200], "server-originated job wake steer must be exempt from 409/422");
				assert.equal(
					stores.chatStore.getChat(wakeChat.id)!.messages.some((m) => m.id === jobSteer.id),
					true,
					"server-originated job wake steer must persist into transcript",
				);

				const probeSteer = buildProbeHandoffSteer(wakeChat.id);
				const probeRes = await handleChatInput(
					wakeChat.id,
					{ type: "steers", steers: [probeSteer] },
					(opts) => {
						const listeners: Array<(e: unknown) => void> = [];
						const state = {
							model: { provider: "openrouter", id: "z-ai/glm-5.3-flash", input: ["text"] },
							messages: [...(opts.messages ?? [])],
						};
						return {
							state,
							subscribe(fn: (e: unknown) => void) {
								listeners.push(fn);
								return () => {
									const idx = listeners.indexOf(fn);
									if (idx >= 0) listeners.splice(idx, 1);
								};
							},
							abort() {},
							async prompt() {},
							async continue() {
								const reply = {
									role: "assistant",
									content: [{ type: "text", text: "Probe handoff ready.\n\nWhat did you notice first?" }],
									stopReason: "stop",
									timestamp: Date.now(),
								};
								state.messages.push(reply as never);
								for (const fn of [...listeners]) {
									fn({ type: "agent_start" });
									fn({ type: "message_end", message: reply });
									fn({ type: "agent_end", messages: [...state.messages] });
								}
							},
						} as unknown as ReturnType<NonNullable<Parameters<typeof handleChatInput>[2]>>;
					},
				);
				assert.equal(probeRes.status, 200, "probe-handoff server wake steer must be exempt");
				await probeRes.text();
			} finally {
				discardChatDeliveries(wakeChat.id);
				setTurnRunner(async (cid, input) => {
					const res = await handleChatInput(cid, input);
					return res.status;
				});
			}
		} finally {
			if (prevKey === undefined) delete process.env.OPENROUTER_API_KEY;
			else process.env.OPENROUTER_API_KEY = prevKey;
		}
	});

	it("P2 #5: ui-stream strips/holds assistant prose in message_start when gateActive is true, while preserving thinking and non-assistant starts", async () => {
		const modelSolution = "int mid = left + (right - left) / 2;";
		const leakedStartProse = "LEAKED_START_PROSE_SENTINEL int mid = left + (right - left) / 2;";
		const cleanFinal = "Focus on avoiding overflow.\n\nHow would you rewrite `(left + right) / 2`?";

		const listeners = new Set<(event: AgentEvent) => void>();
		const state = { messages: [] as AgentMessage[], systemPrompt: "" };
		const emit = (event: AgentEvent) => {
			for (const listener of listeners) listener(event);
		};
		let pass = 0;

		const agent = {
			state,
			subscribe(listener: (event: AgentEvent) => void) {
				listeners.add(listener);
				return () => listeners.delete(listener);
			},
			abort() {},
			steer(msg: AgentMessage) {
				state.messages = [...state.messages, msg];
			},
			async continue() {
				pass += 1;
				if (pass === 1) {
					const userStart = {
						role: "user",
						content: [{ type: "text", text: "Hint please" }],
						timestamp: Date.now(),
					} as unknown as AgentMessage;
					const proseOnlyStart = {
						role: "assistant",
						content: [{ type: "text", text: leakedStartProse }],
						timestamp: Date.now(),
					} as unknown as AgentMessage;
					const mixedStart = {
						role: "assistant",
						content: [
							{ type: "thinking", thinking: "Checking midpoint overflow..." },
							{ type: "text", text: leakedStartProse },
						],
						timestamp: Date.now(),
					} as unknown as AgentMessage;
					const finalEnd = {
						role: "assistant",
						content: [
							{ type: "thinking", thinking: "Checking midpoint overflow..." },
							{ type: "text", text: cleanFinal },
						],
						stopReason: "stop",
						timestamp: Date.now(),
					} as unknown as AgentMessage;

					state.messages.push(finalEnd);
					emit({ type: "message_start", message: userStart } as AgentEvent);
					emit({ type: "message_start", message: proseOnlyStart } as AgentEvent);
					emit({ type: "message_start", message: mixedStart } as AgentEvent);
					emit({ type: "message_end", message: finalEnd } as AgentEvent);
					emit({ type: "agent_end", messages: [...state.messages] } as AgentEvent);
				}
			},
		} as unknown as Agent;

		const handle = runPiTurn({
			agent,
			supervisorGate: createSupervisorGate({
				chatId: "chat_p2_message_start",
				enabled: true,
				adhdMode: true,
				rungCeiling: "H2",
				modelSolution,
				turnIndex: 2,
			}),
			updateFlushMs: 1,
			onFinish: () => {},
		});

		const events = await collectSseEvents(handle.subscribe());
		const rawWire = JSON.stringify(events);
		assert.equal(
			rawWire.includes("LEAKED_START_PROSE_SENTINEL"),
			false,
			"message_start assistant prose MUST NEVER cross SSE when gateActive === true",
		);

		const starts = events.filter((e) => e.type === "message_start");
		// Expect 2 starts: userStart (passed through) and mixedStart (thinking-only after stripping text); proseOnlyStart MUST be held
		assert.equal(starts.length, 2, `Expected 2 visible message_start events, got ${starts.length}`);
		assert.equal((starts[0]!.message as { role?: string }).role, "user");
		const assistantStartContent = (
			starts[1]!.message as { content: Array<{ type: string; text?: string; thinking?: string }> }
		).content;
		assert.equal(
			assistantStartContent.some((b) => b.type === "text"),
			false,
			"assistant message_start must strip text blocks",
		);
		assert.equal(
			assistantStartContent.some((b) => b.type === "thinking"),
			true,
			"assistant message_start must preserve thinking blocks",
		);

		// Deferred start framing: empty/prose-only message_start followed by visible thinking message_updates
		// emits one filtered message_start before message_update so downstream slot trackers do not duplicate cards.
		const listeners2 = new Set<(event: AgentEvent) => void>();
		const state2 = { messages: [] as AgentMessage[], systemPrompt: "" };
		const emit2 = (event: AgentEvent) => {
			for (const listener of listeners2) listener(event);
		};
		const slotAgent = {
			state: state2,
			subscribe(listener: (event: AgentEvent) => void) {
				listeners2.add(listener);
				return () => listeners2.delete(listener);
			},
			abort() {},
			steer(msg: AgentMessage) {
				state2.messages = [...state2.messages, msg];
			},
			async continue() {
				const emptyStart = { role: "assistant", content: [], timestamp: Date.now() } as unknown as AgentMessage;
				const upd1 = {
					role: "assistant",
					content: [
						{ type: "thinking", thinking: "Step 1" },
						{ type: "text", text: leakedStartProse },
					],
					timestamp: Date.now(),
				} as unknown as AgentMessage;
				const upd2 = {
					role: "assistant",
					content: [
						{ type: "thinking", thinking: "Step 1 -> Step 2" },
						{ type: "text", text: leakedStartProse },
					],
					timestamp: Date.now(),
				} as unknown as AgentMessage;
				const endMsg = {
					role: "assistant",
					content: [
						{ type: "thinking", thinking: "Step 1 -> Step 2" },
						{ type: "text", text: cleanFinal },
					],
					stopReason: "stop",
					timestamp: Date.now(),
				} as unknown as AgentMessage;
				state2.messages.push(endMsg);
				emit2({ type: "message_start", message: emptyStart } as AgentEvent);
				emit2({ type: "message_update", message: upd1 } as AgentEvent);
				await new Promise((r) => setTimeout(r, 15));
				emit2({ type: "message_update", message: upd2 } as AgentEvent);
				emit2({ type: "message_end", message: endMsg } as AgentEvent);
				emit2({ type: "agent_end", messages: [...state2.messages] } as AgentEvent);
			},
		} as unknown as Agent;

		const slotHandle = runPiTurn({
			agent: slotAgent,
			supervisorGate: createSupervisorGate({
				chatId: "chat_p2_deferred_start",
				enabled: true,
				adhdMode: true,
				rungCeiling: "H2",
				modelSolution,
				turnIndex: 2,
			}),
			updateFlushMs: 1,
			onFinish: () => {},
		});
		const slotEvents = await collectSseEvents(slotHandle.subscribe());
		assert.equal(
			JSON.stringify(slotEvents).includes("LEAKED_START_PROSE_SENTINEL"),
			false,
			"deferred start + updates must never leak prose",
		);
		const assistantStartIdx = slotEvents.findIndex(
			(e) => e.type === "message_start" && (e.message as { role?: string })?.role === "assistant",
		);
		const firstUpdateIdx = slotEvents.findIndex((e) => e.type === "message_update");
		assert.ok(assistantStartIdx >= 0, "deferred filtered message_start must open a single assistant slot");
		assert.ok(firstUpdateIdx > assistantStartIdx, "message_start must precede message_update");
		assert.equal(
			slotEvents.filter((e) => e.type === "message_start" && (e.message as { role?: string })?.role === "assistant").length,
			1,
			"must emit exactly one assistant message_start per assistant message",
		);
	});
});
