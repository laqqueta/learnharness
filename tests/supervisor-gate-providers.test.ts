import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { Agent, AgentEvent, AgentMessage } from "@earendil-works/pi-agent-core";
import type { SupervisorGateTelemetry } from "../src/server/index.ts";

// Isolate all mutable stores into a disposable mkdtemp directory before loading server modules.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-t3-supervisor-"));
process.env.LH_DATA_DIR = tmpDir;

const {
	countProseWords,
	createInitialSupervisorState,
	newCompactionMarker,
	REDACTION_MARKER,
	compactionCutIndex,
} = await import("../src/core/index.ts");
const {
	createSupervisorGate,
	createSupervisorStore,
	runPiTurn,
	handleChatRequest,
	stores,
	supervisorStore,
	runningTurn,
} = await import("../src/server/index.ts");

after(() => {
	fs.rmSync(tmpDir, { recursive: true, force: true });
});

interface SimulatedAcpAgentOptions {
	/** Scripted passes invoked on each `agent.continue()` call (bypasses Pi streamFn, mirroring createAcpFrontendAgent). */
	passes: Array<
		(
			emit: (event: AgentEvent) => void,
			messages: AgentMessage[],
		) => Promise<void> | void
	>;
}

function createSimulatedAcpAgent(options: SimulatedAcpAgentOptions): Agent {
	const listeners = new Set<(event: AgentEvent) => void>();
	const state = {
		messages: [] as AgentMessage[],
		systemPrompt: "",
	};
	let passIndex = 0;

	const emit = (event: AgentEvent) => {
		for (const listener of listeners) listener(event);
	};

	return {
		state,
		subscribe(listener: (event: AgentEvent) => void) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		async continue() {
			const pass = options.passes[passIndex++];
			if (!pass) throw new Error("No scripted ACP pass remaining");
			await pass(emit, state.messages);
		},
		abort() {},
		steer(msg: AgentMessage) {
			state.messages = [...state.messages, msg];
		},
	} as unknown as Agent;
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

describe("T3: Compaction-Proof Supervisor Store & Buffer-Then-Release Gate", () => {
	it("Fixture 1: ACP provider bypass blocked — 200w leaked draft buffered on message_update, thinking streams live, revised once to <=125w on message_end", async () => {
		const modelSolution = "int mid = left + (right - left) / 2;\nreturn mid;";
		const bloatedLeak =
			Array.from({ length: 200 }, (_, i) => `explain${i + 1}`).join(" ") +
			"\n\n```java\nint mid = left + (right - left) / 2;\nreturn mid;\n```";
		const validRevision =
			"Check the loop bounds before updating the midpoint.\n\nWhy does `(left + right) / 2` risk integer overflow?";

		const telemetryEvents: SupervisorGateTelemetry[] = [];
		const persistedBatches: AgentMessage[][] = [];
		const observedPrompts: string[] = [];

		const acpAgent = createSimulatedAcpAgent({
			passes: [
				(emit, messages) => {
					const assistant: AgentMessage = {
						role: "assistant",
						content: [
							{ type: "thinking", thinking: "Inspecting binary search overflow trap..." },
							{ type: "text", text: bloatedLeak },
						],
						stopReason: "stop",
						timestamp: Date.now(),
					} as unknown as AgentMessage;
					messages.push(assistant);
					emit({ type: "message_update", message: assistant } as AgentEvent);
					emit({ type: "message_end", message: assistant } as AgentEvent);
					emit({ type: "agent_end", messages: [...messages] } as AgentEvent);
				},
				(emit, messages) => {
					const lastUser = messages.at(-1) as { content?: Array<{ type: string; text?: string }> };
					observedPrompts.push(lastUser?.content?.[0]?.text ?? "");
					const revised: AgentMessage = {
						role: "assistant",
						content: [
							{ type: "thinking", thinking: "Trimming to H2 ceiling..." },
							{ type: "text", text: validRevision },
						],
						stopReason: "stop",
						timestamp: Date.now(),
					} as unknown as AgentMessage;
					messages.push(revised);
					emit({ type: "message_update", message: revised } as AgentEvent);
					emit({ type: "message_end", message: revised } as AgentEvent);
					emit({ type: "agent_end", messages: [...messages] } as AgentEvent);
				},
			],
		});

		const gate = createSupervisorGate({
			chatId: "chat_acp_fixture1",
			enabled: true,
			adhdMode: true,
			rungCeiling: "H2",
			modelSolution,
			turnIndex: 2,
			onTelemetry: (t) => telemetryEvents.push(t),
		});

		const handle = runPiTurn({
			agent: acpAgent,
			supervisorGate: gate,
			updateFlushMs: 1,
			onFinish: (msgs) => {
				persistedBatches.push(msgs);
			},
		});

		const events = await collectSseEvents(handle.subscribe());

		// 1. Learner-facing prose MUST NOT be emitted on any message_update
		const updates = events.filter((e) => e.type === "message_update");
		assert.ok(updates.length >= 1, "thinking chunks must stream live on message_update");
		for (const u of updates) {
			const content = ((u.message as { content?: Array<{ type: string; text?: string; thinking?: string }> })?.content ?? []);
			assert.equal(
				content.some((b) => b.type === "text"),
				false,
				"learner-facing text block must never cross SSE on message_update",
			);
			assert.ok(
				content.some((b) => b.type === "thinking"),
				"thinking blocks must stream live immediately",
			);
		}

		// 2. Violating 200-word leaked draft must never appear anywhere on the SSE wire
		const rawWire = JSON.stringify(events);
		assert.equal(rawWire.includes("explain150"), false, "200w leaked draft must never cross SSE");
		assert.equal(rawWire.includes("int mid = left + (right - left) / 2;"), false, "leaked code must never cross SSE");

		// 3. Auto-revised once with Principle-4 revision prompt, and validated <=125w prose released at message_end
		assert.equal(observedPrompts.length, 1);
		assert.ok(observedPrompts[0]!.includes("ANSWER_LEAK_EXACT"));
		assert.ok(observedPrompts[0]!.includes("WORD_LIMIT_EXCEEDED"));

		const assistantEnds = events.filter(
			(e) => e.type === "message_end" && (e.message as { role?: string })?.role === "assistant",
		);
		assert.equal(assistantEnds.length, 1, "only the validated revised message_end should reach SSE");
		const finalText = (
			(assistantEnds[0]!.message as { content: Array<{ type: string; text?: string }> }).content.find(
				(b) => b.type === "text",
			)?.text ?? ""
		);
		assert.equal(finalText, validRevision);
		assert.ok(countProseWords(finalText) <= 125);

		// 4. Persisted transcript drops rejected draft & synthetic revision prompt
		assert.equal(persistedBatches.length, 1);
		assert.equal(persistedBatches[0]!.length, 1);
		assert.equal(telemetryEvents.length, 1);
		assert.equal(telemetryEvents[0]!.revisionAttempted, true);
		assert.equal(telemetryEvents[0]!.fallbackApplied, false);
	});

	it("Fixture 2: 2nd-violation & CLI refusal fallback (Claude Code Issue #474) redacts/truncates and settles cleanly", async () => {
		const modelSolution = "return nums[mid] == target ? mid : -1;";
		const leakingDraft =
			"Great try! " +
			Array.from({ length: 150 }, (_, i) => `word${i + 1}`).join(" ") +
			"\n\n```java\nreturn nums[mid] == target ? mid : -1;\n```";

		// Case A: Provider refuses revision #1 by throwing (simulating Claude Code CLI refusal)
		const refusalTelemetry: SupervisorGateTelemetry[] = [];
		let settledRefusal = false;
		const refusingAgent = createSimulatedAcpAgent({
			passes: [
				(emit, messages) => {
					const assistant: AgentMessage = {
						role: "assistant",
						content: [{ type: "text", text: leakingDraft }],
						stopReason: "stop",
						timestamp: Date.now(),
					} as unknown as AgentMessage;
					messages.push(assistant);
					emit({ type: "message_end", message: assistant } as AgentEvent);
					emit({ type: "agent_end", messages: [...messages] } as AgentEvent);
				},
				() => {
					throw new Error("Claude Code CLI refused revision turn (#474)");
				},
			],
		});

		const refusalHandle = runPiTurn({
			agent: refusingAgent,
			supervisorGate: createSupervisorGate({
				chatId: "chat_cli_refusal",
				enabled: true,
				adhdMode: true,
				rungCeiling: "H2",
				modelSolution,
				turnIndex: 2,
				onTelemetry: (t) => refusalTelemetry.push(t),
			}),
			updateFlushMs: 1,
			onFinish: () => {
				settledRefusal = true;
			},
		});

		const refusalEvents = await collectSseEvents(refusalHandle.subscribe());
		assert.equal(settledRefusal, true, "turn liveness must settle cleanly on CLI refusal");
		assert.equal(refusalTelemetry.length, 1);
		assert.equal(refusalTelemetry[0]!.fallbackApplied, true);
		assert.equal(refusalTelemetry[0]!.refusalRecovered, true);

		const refusalEnd = refusalEvents.find(
			(e) => e.type === "message_end" && (e.message as { role?: string })?.role === "assistant",
		);
		assert.ok(refusalEnd);
		const refusalText =
			(refusalEnd!.message as { content: Array<{ type: string; text?: string }> }).content.find(
				(b) => b.type === "text",
			)?.text ?? "";
		assert.ok(countProseWords(refusalText) <= 125);
		assert.ok(refusalText.includes(REDACTION_MARKER));
		assert.equal(refusalText.includes("return nums[mid] == target ? mid : -1;"), false);

		// Case B: Provider emits a 2nd leaking draft on revision #1
		const secondLeakTelemetry: SupervisorGateTelemetry[] = [];
		let settledSecondLeak = false;
		const repeatLeakAgent = createSimulatedAcpAgent({
			passes: [
				(emit, messages) => {
					const m1 = {
						role: "assistant",
						content: [{ type: "text", text: leakingDraft }],
						stopReason: "stop",
						timestamp: Date.now(),
					} as unknown as AgentMessage;
					messages.push(m1);
					emit({ type: "message_end", message: m1 } as AgentEvent);
					emit({ type: "agent_end", messages: [...messages] } as AgentEvent);
				},
				(emit, messages) => {
					const m2 = {
						role: "assistant",
						content: [{ type: "text", text: leakingDraft }],
						stopReason: "stop",
						timestamp: Date.now(),
					} as unknown as AgentMessage;
					messages.push(m2);
					emit({ type: "message_end", message: m2 } as AgentEvent);
					emit({ type: "agent_end", messages: [...messages] } as AgentEvent);
				},
			],
		});

		const secondHandle = runPiTurn({
			agent: repeatLeakAgent,
			supervisorGate: createSupervisorGate({
				chatId: "chat_second_leak",
				enabled: true,
				adhdMode: true,
				rungCeiling: "H2",
				modelSolution,
				turnIndex: 2,
				onTelemetry: (t) => secondLeakTelemetry.push(t),
			}),
			updateFlushMs: 1,
			onFinish: () => {
				settledSecondLeak = true;
			},
		});

		const secondEvents = await collectSseEvents(secondHandle.subscribe());
		assert.equal(settledSecondLeak, true);
		assert.equal(secondLeakTelemetry.length, 1);
		assert.equal(secondLeakTelemetry[0]!.revisionAttempted, true);
		assert.equal(secondLeakTelemetry[0]!.fallbackApplied, true);
		const secondEnd = secondEvents.find(
			(e) => e.type === "message_end" && (e.message as { role?: string })?.role === "assistant",
		);
		const secondText =
			(secondEnd!.message as { content: Array<{ type: string; text?: string }> }).content.find(
				(b) => b.type === "text",
			)?.text ?? "";
		assert.ok(countProseWords(secondText) <= 125);
		assert.ok(secondText.includes(REDACTION_MARKER));
	});

	it("Fixture 3: compaction-survival invariant — H3 & consecutiveMisses=1 persist across compaction cut and reload", async () => {
		const chat = stores.chatStore.createChat("Compaction survival test");
		stores.chatStore.saveSettings(chat.id, {
			adhdMode: true,
			model: { provider: "deepseek", id: "deepseek-flash" },
		});

		// Persist mid-problem H3 state into data/supervisor/<chatId>.json
		const h3State = {
			...createInitialSupervisorState(chat.id, Date.UTC(2026, 11, 21, 10, 0, 0), "n_jvm_dispatch"),
			currentRung: "H3" as const,
			consecutiveMisses: 1,
			lastOutcome: "gap" as const,
		};
		supervisorStore.write(h3State);

		// Simulate a long transcript and apply a real compaction cut marker from src/core/compaction.ts
		const syntheticHistory = Array.from({ length: 10 }, (_, i) => ({
			id: `msg_${i}`,
			role: i % 2 === 0 ? "user" : "assistant",
			content: [{ type: "text", text: `Turn ${i} `.repeat(30) }],
			timestamp: Date.UTC(2026, 11, 21, 10, i, 0),
			...(i % 2 === 1 ? { stopReason: "stop" } : {}),
		})) as unknown as Parameters<typeof stores.chatStore.saveMessages>[1];
		const cutIdx = compactionCutIndex(syntheticHistory, 50);
		assert.ok(cutIdx >= 0);
		const firstKeptId = syntheticHistory[Math.min(cutIdx, syntheticHistory.length - 1)]!.id;
		const marker = newCompactionMarker("Compacted earlier Java session turns.", {
			firstKeptMessageId: firstKeptId,
			tokensBefore: 160_000,
			at: new Date(Date.UTC(2026, 11, 21, 10, 20, 0)).toISOString(),
			model: "deepseek:deepseek-flash",
		});
		stores.chatStore.saveMessages(chat.id, [...syntheticHistory, marker]);

		// Reload chat and run next turn through chat-handler: verify H3 directive is injected into systemPrompt
		let capturedDirective = "";
		const prevKey = process.env.DEEPSEEK_API_KEY;
		process.env.DEEPSEEK_API_KEY = "sk-test-t3-offline";
		try {
			const req = new Request("http://localhost/api/chat", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					chatId: chat.id,
					input: { type: "text", text: "still stuck on virtual dispatch" },
				}),
			});

			const res = await handleChatRequest(req, (opts) => {
				capturedDirective = opts.supervisorDirective ?? "";
				return createSimulatedAcpAgent({
					passes: [
						(emit, messages) => {
							const reply = {
								role: "assistant",
								content: [{ type: "text", text: "JVM dynamic dispatch resolves overridden methods by runtime object type.\n\nWhich class's method runs on `Parent p = new Child(); p.run();`?" }],
								stopReason: "stop",
								timestamp: Date.now(),
							} as unknown as AgentMessage;
							messages.push(reply);
							emit({ type: "message_end", message: reply } as AgentEvent);
							emit({ type: "agent_end", messages: [...messages] } as AgentEvent);
						},
					],
				}) as unknown as ReturnType<NonNullable<Parameters<typeof handleChatRequest>[1]>>;
			});

			assert.equal(res.status, 200);
			const live = runningTurn(chat.id);
			if (live) await collectSseEvents(live.subscribe());
		} finally {
			if (prevKey === undefined) delete process.env.DEEPSEEK_API_KEY;
			else process.env.DEEPSEEK_API_KEY = prevKey;
		}

		assert.ok(capturedDirective.includes("Allowed Hint Rung Ceiling: H3"));
		const reloadedSidecar = supervisorStore.read(chat.id);
		assert.ok(reloadedSidecar);
		assert.equal(reloadedSidecar!.currentRung, "H3");
		assert.equal(reloadedSidecar!.consecutiveMisses, 1);
	});

	it("Fixture 4: corrupt sidecar recovery — malformed JSON logs warning and resets safely without crashing", () => {
		const warnings: string[] = [];
		const isolatedDir = path.join(tmpDir, "corrupt-supervisor");
		const store = createSupervisorStore(isolatedDir, {
			warn: (...args: unknown[]) => {
				warnings.push(args.map(String).join(" "));
			},
		});

		fs.mkdirSync(isolatedDir, { recursive: true });
		fs.writeFileSync(path.join(isolatedDir, "chat_corrupt.json"), "{ not valid json !!!", "utf-8");

		const recovered = store.read("chat_corrupt", Date.UTC(2026, 11, 21, 11, 0, 0));
		assert.ok(recovered, "corrupt sidecar must recover to valid state instead of crashing");
		assert.equal(recovered!.chatId, "chat_corrupt");
		assert.equal(recovered!.currentRung, "H0");
		assert.equal(recovered!.consecutiveMisses, 0);
		assert.ok(
			warnings.some((w) => w.includes("chat_corrupt") && w.includes("malformed JSON")),
			`Expected warning log on corrupt sidecar, got: ${JSON.stringify(warnings)}`,
		);

		// Sidecar on disk is now valid JSON
		const onDisk = JSON.parse(fs.readFileSync(path.join(isolatedDir, "chat_corrupt.json"), "utf-8"));
		assert.equal(onDisk.version, 1);
		assert.equal(onDisk.currentRung, "H0");
	});

	it("Multi-message tool-call turn preserves toolCall blocks on SSE without triggering stale duplicate revision", async () => {
		let continueCalls = 0;
		const agent = createSimulatedAcpAgent({
			passes: [
				(emit, messages) => {
					continueCalls += 1;
					const msg1 = {
						role: "assistant",
						content: [
							{ type: "text", text: "Great try! Let me pose a quick check." },
							{ type: "toolCall", id: "call_tool_1", name: "quiz", arguments: { nodeId: "n_1" } },
						],
						stopReason: "toolUse",
						timestamp: Date.now(),
					} as unknown as AgentMessage;
					const msg2 = {
						role: "assistant",
						content: [{ type: "text", text: "Focus on line 3.\n\nWhat type does `list.get(0)` return?" }],
						stopReason: "stop",
						timestamp: Date.now(),
					} as unknown as AgentMessage;
					messages.push(msg1, msg2);
					emit({ type: "message_end", message: msg1 } as AgentEvent);
					emit({ type: "message_end", message: msg2 } as AgentEvent);
					emit({ type: "agent_end", messages: [...messages] } as AgentEvent);
				},
			],
		});

		const handle = runPiTurn({
			agent,
			supervisorGate: createSupervisorGate({
				chatId: "chat_multi_msg_tool",
				enabled: true,
				adhdMode: true,
				rungCeiling: "H2",
				turnIndex: 2,
			}),
			updateFlushMs: 1,
			onFinish: () => {},
		});

		const events = await collectSseEvents(handle.subscribe());
		assert.equal(continueCalls, 1, "must not fire stale revision pass after msg2 succeeded");
		const ends = events.filter(
			(e) => e.type === "message_end" && (e.message as { role?: string })?.role === "assistant",
		);
		assert.equal(ends.length, 2);
		const msg1Content = (ends[0]!.message as { content: Array<{ type: string; text?: string }> }).content;
		assert.ok(msg1Content.some((b) => b.type === "toolCall"), "toolCall block must survive on SSE");
		const msg1Text = msg1Content.find((b) => b.type === "text")?.text ?? "";
		assert.equal(msg1Text.includes("Great try!"), false, "sycophantic opener redacted in place");
	});
});
