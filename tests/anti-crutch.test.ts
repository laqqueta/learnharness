import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "lh-anti-crutch-test-"));
process.env.LH_DATA_DIR = TMP_DIR;

const { analyzeTracebackSubmission, evaluateAntiCrutchGate } = await import("../src/core/anti-crutch.ts");
const { createChat, handleChatInput, masteryService, stores, supervisorStore, writeSettingsRecord } = await import("../src/server/index.ts");

const RAW_NPE_TRACE = [
	'Exception in thread "main" java.lang.NullPointerException: Cannot invoke "String.length()" because "ref" is null',
	"\tat Main.main(Main.java:4)",
].join("\n");

const RAW_AIOOBE_TRACE = [
	'Exception in thread "main" java.lang.ArrayIndexOutOfBoundsException: Index 5 out of bounds for length 5',
	"\tat Main.scan(Main.java:12)",
	"\tat Main.main(Main.java:5)",
].join("\n");

describe("T11 — Anti-Crutch Input Gate (REQ-022, EV-01)", () => {
	after(() => {
		fs.rmSync(TMP_DIR, { recursive: true, force: true });
	});

	it("Fixture 7 (unit): intercepts >=2 consecutive raw stack-trace dumps with empty hypothesis, allows paste with 1-line hypothesis", () => {
		// 1st raw traceback dump -> allowed (consecutiveDumps = 1)
		const first = evaluateAntiCrutchGate({
			currentText: RAW_NPE_TRACE,
			priorUserTexts: [],
		});
		assert.equal(first.blocked, false);
		assert.equal(first.consecutiveDumps, 1);

		// 2nd consecutive raw traceback dump with empty hypothesis -> BLOCKED
		const second = evaluateAntiCrutchGate({
			currentText: RAW_AIOOBE_TRACE,
			priorUserTexts: [RAW_NPE_TRACE],
		});
		assert.equal(second.blocked, true);
		assert.equal(second.consecutiveDumps, 2);
		assert.ok(second.prompt && /hypothesis|failing line/i.test(second.prompt));

		// Paste accompanied by learner 1-line hypothesis -> ALLOWED through
		const withHypothesis = evaluateAntiCrutchGate({
			currentText: `I think ref is null because line 4 reads before init.\n\n${RAW_NPE_TRACE}`,
			priorUserTexts: [RAW_NPE_TRACE],
		});
		assert.equal(withHypothesis.blocked, false);
		assert.equal(withHypothesis.consecutiveDumps, 0);

		const analysis = analyzeTracebackSubmission(`help\n${RAW_NPE_TRACE}`);
		assert.equal(analysis.isTraceback, true);
		assert.equal(analysis.hasHypothesis, false);

		// Real javac compiler error dump with echoed source line + caret MUST be blocked on 2nd paste
		const javacDump = [
			"Main.java:4: error: cannot find symbol",
			"    System.out.println(foo.length());",
			"                       ^",
			"  symbol:   variable foo",
			"  location: class Main",
			"1 error",
		].join("\n");
		const javacGate = evaluateAntiCrutchGate({
			currentText: javacDump,
			priorUserTexts: [javacDump],
		});
		assert.equal(javacGate.blocked, true, "Consecutive raw javac compiler error dumps must be blocked");
		assert.equal(javacGate.consecutiveDumps, 2);

		// Python traceback with indented echoed source line MUST also be blocked on 2nd paste
		const pyDump = [
			"Traceback (most recent call last):",
			'  File "app.py", line 10, in <module>',
			"    result = items[index] + compute_value(extra)",
			"IndexError: list index out of range",
		].join("\n");
		const pyGate = evaluateAntiCrutchGate({
			currentText: pyDump,
			priorUserTexts: [pyDump],
		});
		assert.equal(pyGate.blocked, true, "Consecutive raw Python tracebacks must be blocked");
	});

	it("Fixture 7 (server pre-dispatch): blocks 2nd consecutive raw traceback dump in handleChatInput BEFORE LLM dispatch when adhdMode is true", async () => {
		const chat = createChat("Debugging NPE");
		stores.chatStore.saveSettings(chat.id, { adhdMode: true });
		stores.chatStore.saveMessages(chat.id, [
			{
				id: "u_trace_1",
				role: "user",
				content: [{ type: "text", text: RAW_NPE_TRACE }],
				timestamp: 1_000,
			},
		]);

		let agentInvoked = false;
		const res = await handleChatInput(
			chat.id,
			{ type: "text", text: RAW_AIOOBE_TRACE },
			() => {
				agentInvoked = true;
				throw new Error("buildAgent must not be called when Anti-Crutch Gate intercepts");
			},
		);
		assert.equal(res.status, 422);
		assert.equal(agentInvoked, false, "LLM agent MUST NOT be dispatched on Anti-Crutch intercept");
		const payload = (await res.json()) as { code: string; error: string; consecutiveDumps: number };
		assert.equal(payload.code, "anti_crutch_hypothesis_required");
		assert.equal(payload.consecutiveDumps, 2);
		assert.match(payload.error, /hypothesis/i);
	});

	it("P0 cross-slice regression: multi-turn Practice settle updates both Mastery Ledger and Supervisor FSM rung from full persisted transcript", async () => {
		const prevKey = process.env.OPENROUTER_API_KEY;
		process.env.OPENROUTER_API_KEY ??= "test-key-presence-gate";
		writeSettingsRecord({
			version: 1,
			models: {
				strong: { provider: "openrouter", id: "z-ai/glm-5.3-flash" },
				medium: { provider: "openrouter", id: "z-ai/glm-5.3-flash" },
				weak: { provider: "openrouter", id: "z-ai/glm-5.3-flash" },
			},
		});
		try {
		const chat = createChat("Multi-turn practice reconciliation", "practice");
		stores.chatStore.saveSettings(chat.id, {
			adhdMode: true,
			model: { provider: "openrouter", id: "z-ai/glm-5.3-flash" },
		});
		// Turn 1 persisted earlier: problem pose targeting n_multi_1
		stores.chatStore.saveMessages(chat.id, [
			{
				id: "p_turn1_u",
				role: "user",
				content: [{ type: "text", text: "Give me a Java erasure problem." }],
				timestamp: 1000,
			},
			{
				id: "p_turn1_a",
				role: "assistant",
				content: [
					{
						type: "toolCall",
						id: "call_prob_multi",
						name: "problem",
						arguments: { target: ["n_multi_1"], modelSolution: "List<?> raw" },
					},
				],
				stopReason: "toolUse",
				timestamp: 1100,
			},
			{
				id: "p_turn1_tr",
				role: "toolResult",
				toolCallId: "call_prob_multi",
				toolName: "problem",
				isError: false,
				content: [{ type: "text", text: "posed" }],
				timestamp: 1101,
			},
		] as unknown as Parameters<typeof stores.chatStore.saveMessages>[1]);

		// Turn 2: faux agent emits conclude({ outcome: "failed" }) -> must reconcile n_multi_1 AND advance supervisor FSM beyond H0
		const res = await handleChatInput(
			chat.id,
			{ type: "text", text: "I think List<Integer> is reified at runtime." },
			(opts) => {
				const listeners: Array<(e: unknown) => void> = [];
				const state = {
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
						const assistantConclude = {
							role: "assistant",
							content: [
								{
									type: "toolCall",
									id: "call_conc_multi",
									name: "conclude",
									arguments: { outcome: "failed" },
								},
								{ type: "text", text: "Not quite.\n\nCheck what javac emits in the bytecode descriptor?" },
							],
							stopReason: "stop",
							timestamp: 2000,
						};
						const concludeResult = {
							role: "toolResult",
							toolCallId: "call_conc_multi",
							toolName: "conclude",
							isError: false,
							content: [{ type: "text", text: "concluded" }],
							timestamp: 2001,
						};
						state.messages.push(assistantConclude as never, concludeResult as never);
						for (const fn of [...listeners]) {
							fn({ type: "agent_start" });
							fn({ type: "message_end", message: assistantConclude });
							fn({ type: "message_end", message: concludeResult });
							fn({ type: "agent_end", messages: [...state.messages] });
						}
					},
				} as unknown as ReturnType<NonNullable<Parameters<typeof handleChatInput>[2]>>;
			},
		);
		assert.equal(res.status, 200);
		await res.text();

		// Wait briefly for background turn settlement callback
		for (let i = 0; i < 40; i++) {
			if (masteryService.getRecord("n_multi_1")) break;
			await new Promise((r) => setTimeout(r, 25));
		}

		const rec = masteryService.getRecord("n_multi_1");
		assert.ok(rec, "Multi-turn Practice conclude MUST reconcile n_multi_1 into Mastery Ledger");
		assert.equal(rec.lastOutcome, "gap");

		const sup = supervisorStore.read(chat.id);
		assert.ok(sup, "Supervisor sidecar must exist");
		assert.equal(sup.conceptId, "n_multi_1");
		assert.equal(sup.consecutiveMisses, 1);
		assert.notEqual(sup.currentRung, "H0", "Supervisor FSM must advance past H0 after a missed attempt");
		} finally {
			if (prevKey === undefined) delete process.env.OPENROUTER_API_KEY;
			else process.env.OPENROUTER_API_KEY = prevKey;
		}
	});
});
