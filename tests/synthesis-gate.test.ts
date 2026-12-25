import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import type { MissionState, SynthesisDiffResult } from "../src/core/mission.ts";

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "lh-synthesis-gate-test-"));
process.env.LH_DATA_DIR = TMP_DIR;

const missionCore = await import("../src/core/mission.ts");
const route = await import("../app/api/missions/[chatId]/route.ts");
const { createChat, handleChatInput, stores, masteryService } = await import("../src/server/index.ts");

function reqJson(url: string, body: unknown): Request {
	return new Request(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

describe("T8 — Screen-Off 3-Minute Whole-Concept Synthesis Gate & KG Diff (REQ-013, REQ-014)", () => {
	after(() => {
		fs.rmSync(TMP_DIR, { recursive: true, force: true });
	});

	it("Fixture 1: transcript veil and chat send-block enforced while synthesis_locked, released only on submit or explicit defer", async () => {
		const chatId = "synth_veil_chat";
		const ctx = { params: Promise.resolve({ chatId }) };

		// Start a 15m mission
		const startRes = await route.POST(
			reqJson(`http://test/api/missions/${chatId}`, {
				action: "start",
				targetText: "Java memory model happens-before",
				durationMs: 900_000,
				nowMs: 100_000,
			}),
			ctx,
		);
		assert.equal(startRes.status, 201);
		const started = (await startRes.json()) as { mission: MissionState };
		assert.equal(missionCore.isTranscriptVeilActive(started.mission, 100_000), false);
		assert.equal(missionCore.isChatSendBlockedByMission(started.mission, 100_000), false);

		// Trying to submit synthesis before synthesis_locked must be rejected (400)
		const earlySubmit = await route.POST(
			reqJson(`http://test/api/missions/${chatId}`, {
				action: "submit_synthesis",
				recallText: "premature",
				inputMode: "text",
				nowMs: 200_000,
			}),
			ctx,
		);
		assert.equal(earlySubmit.status, 400);

		// Timer reaches 0 -> synthesis_locked -> veil active + chat sends blocked
		const lockedGet = await route.GET(
			new Request(`http://test/api/missions/${chatId}?nowMs=${100_000 + 900_000}`),
			ctx,
		);
		const lockedData = (await lockedGet.json()) as { mission: MissionState };
		assert.equal(lockedData.mission.phase, "synthesis_locked");
		assert.equal(missionCore.isTranscriptVeilActive(lockedData.mission, 1_000_000), true);
		assert.equal(missionCore.isChatSendBlockedByMission(lockedData.mission, 1_000_000), true);

		// Explicit defer unlocks veil and releases chat send block
		const deferRes = await route.POST(
			reqJson(`http://test/api/missions/${chatId}`, {
				action: "defer_synthesis",
				nowMs: 1_010_000,
			}),
			ctx,
		);
		assert.equal(deferRes.status, 200);
		const deferred = (await deferRes.json()) as { mission: MissionState };
		assert.equal(deferred.mission.phase, "deferred");
		assert.equal(missionCore.isTranscriptVeilActive(deferred.mission, 1_010_000), false);
		assert.equal(missionCore.isChatSendBlockedByMission(deferred.mission, 1_010_000), false);
	});

	it("Fixture 2: missing local Parakeet STT model or empty STT transcript gracefully falls back to text mode without blocking submission", () => {
		const missing = missionCore.resolveSynthesisSttAvailability({
			model: { id: "parakeet-v3", label: "Parakeet v3", state: "missing", totalBytes: 600_000_000 },
		});
		assert.equal(missing.canDictate, false);
		assert.equal(missing.fallbackToText, true);
		assert.ok(missing.notice && missing.notice.length > 0);

		const emptyTranscript = missionCore.resolveSynthesisSttAvailability(
			{ model: { id: "parakeet-v3", label: "Parakeet v3", state: "ready", totalBytes: 600_000_000 } },
			"",
		);
		assert.equal(emptyTranscript.canDictate, true);
		assert.equal(emptyTranscript.fallbackToText, true);
		assert.ok(emptyTranscript.notice && emptyTranscript.notice.length > 0);

		// Submission still succeeds cleanly in text mode when STT returned ""
		const started = missionCore.createMissionState({
			chatId: "stt_fallback_chat",
			targetText: "Generics erasure",
			durationMs: 900_000,
			nowMs: 0,
		});
		assert.equal(started.ok, true);
		const locked = missionCore.triggerWrapAndRecall(started.state, 900_000);
		const submitted = missionCore.submitMissionSynthesis(locked, {
			recallText: "Java erases generic type parameters at compile time into raw Object or upper bounds.",
			inputMode: "text",
			propositions: [],
			nowMs: 920_000,
		});
		assert.equal(submitted.ok, true);
		assert.equal(submitted.state.phase, "completed");
		assert.equal(submitted.state.synthesis?.inputMode, "text");
	});

	it("Fixture 3: deterministic KG proposition diff matches n_1 & n_2, flags n_3 missed, handles cold 0-proposition fallback, and confirms missed concepts via Mastery Service", async () => {
		const chatId = "synth_kg_diff_chat";
		const ctx = { params: Promise.resolve({ chatId }) };

		// Seed 3 extracted KG propositions for this chat
		for (const node of [
			{
				id: "n_1",
				name: "Type erasure",
				statement: "Java compiler erases generic type arguments into raw types or upper bounds in bytecode.",
				aliases: ["generics erasure"],
				createdAt: "2026-12-21T00:00:00.000Z",
				provenance: [{ chatId, messageId: "m1" }],
			},
			{
				id: "n_2",
				name: "Bridge methods",
				statement: "Javac synthesizes bridge methods to preserve polymorphism after generic type erasure.",
				aliases: ["synthetic bridge method"],
				createdAt: "2026-12-21T00:00:00.000Z",
				provenance: [{ chatId, messageId: "m2" }],
			},
			{
				id: "n_3",
				name: "Heap pollution",
				statement: "Heap pollution occurs when a parameterized variable refers to an object of an incompatible raw type.",
				aliases: ["unchecked cast pollution"],
				createdAt: "2026-12-21T00:00:00.000Z",
				provenance: [{ chatId, messageId: "m3" }],
			},
		]) {
			stores.graphStore.appendNode(node);
		}

		// Start and immediately trigger Wrap & Recall
		await route.POST(
			reqJson(`http://test/api/missions/${chatId}`, {
				action: "start",
				targetText: "Java generics bytecode",
				durationMs: 900_000,
				nowMs: 1_000,
			}),
			ctx,
		);
		await route.POST(
			reqJson(`http://test/api/missions/${chatId}`, {
				action: "wrap",
				nowMs: 2_000,
			}),
			ctx,
		);

		// Submit recall covering n_1 and n_2, omitting n_3
		const submitRes = await route.POST(
			reqJson(`http://test/api/missions/${chatId}`, {
				action: "submit_synthesis",
				recallText:
					"During compilation, type erasure replaces generic parameters with upper bounds, and javac inserts bridge methods so overriding still works.",
				inputMode: "mixed",
				nowMs: 30_000,
			}),
			ctx,
		);
		assert.equal(submitRes.status, 200);
		const submitData = (await submitRes.json()) as {
			mission: MissionState;
			diff: SynthesisDiffResult;
		};
		assert.equal(submitData.diff.mode, "deterministic_kg_diff");
		assert.deepEqual(submitData.diff.matchedConceptIds, ["n_1", "n_2"]);
		assert.deepEqual(submitData.diff.missedConceptIds, ["n_3"]);
		assert.equal(submitData.mission.phase, "completed");

		// Confirm missed proposition promotion through single-writer Mastery Service
		const confirmRes = await route.POST(
			reqJson(`http://test/api/missions/${chatId}`, {
				action: "confirm_mastery",
				nowMs: 35_000,
			}),
			ctx,
		);
		assert.equal(confirmRes.status, 200);
		const confirmData = (await confirmRes.json()) as {
			mission: MissionState;
			promotedConceptIds: string[];
		};
		assert.deepEqual(confirmData.promotedConceptIds, ["n_3"]);
		assert.equal(confirmData.mission.synthesis?.promotedToMastery, true);

		const masteryRecord = masteryService.getRecord("n_3", 35_000);
		assert.ok(masteryRecord, "n_3 should be recorded in single-writer Mastery Ledger");
		assert.equal(masteryRecord.lastOutcome, "gap");
		assert.equal(masteryRecord.graphStatus, "linked");

		// Cold session with 0 KG propositions falls back cleanly without crashing
		const coldDiff = missionCore.diffSynthesisAgainstPropositions(
			"We explored how HashMap buckets grow in powers of two.",
			[],
			["Bucket indexing", "Load factor 0.75"],
		);
		assert.equal(coldDiff.mode, "freeform_fallback");
		assert.deepEqual(coldDiff.matchedConceptIds, []);
		assert.deepEqual(coldDiff.missedConceptIds, []);
		assert.deepEqual(coldDiff.planNodeLabels, ["Bucket indexing", "Load factor 0.75"]);
		assert.equal(coldDiff.fallbackNotice && coldDiff.fallbackNotice.length > 0, true);

		// P1 regression: sharing 2 generic words ("raw", "type") must NOT falsely match unrelated Heap pollution
		const precisionDiff = missionCore.diffSynthesisAgainstPropositions(
			"Type erasure converts generic type arguments into raw type or Object bounds.",
			[
				{
					id: "n_1",
					name: "Type erasure",
					statement: "Java compiler erases generic type arguments into raw types or upper bounds in bytecode.",
				},
				{
					id: "n_3",
					name: "Heap pollution",
					statement: "Heap pollution occurs when a parameterized variable refers to an object of an incompatible raw type.",
				},
			],
		);
		assert.deepEqual(precisionDiff.matchedConceptIds, ["n_1"]);
		assert.deepEqual(precisionDiff.missedConceptIds, ["n_3"]);

		// P2 regression: server-side handleChatInput returns 409 synthesis_locked while mission is locked in adhdMode
		const lockedChat = createChat("Locked session gate check");
		stores.chatStore.saveSettings(lockedChat.id, { adhdMode: true });
		await route.POST(
			reqJson(`http://test/api/missions/${lockedChat.id}`, {
				action: "start",
				targetText: "Verify server lock",
				durationMs: 900_000,
				nowMs: 1_000,
			}),
			{ params: Promise.resolve({ chatId: lockedChat.id }) },
		);
		await route.POST(
			reqJson(`http://test/api/missions/${lockedChat.id}`, {
				action: "wrap",
				nowMs: 2_000,
			}),
			{ params: Promise.resolve({ chatId: lockedChat.id }) },
		);
		// Starting a new mission while synthesis_locked must return 409
		const restartBlocked = await route.POST(
			reqJson(`http://test/api/missions/${lockedChat.id}`, {
				action: "start",
				targetText: "Bypass attempt",
				durationMs: 900_000,
				nowMs: 3_000,
			}),
			{ params: Promise.resolve({ chatId: lockedChat.id }) },
		);
		assert.equal(restartBlocked.status, 409);

		let dispatched = false;
		const chatBlocked = await handleChatInput(
			lockedChat.id,
			{ type: "text", text: "Can we skip recall?" },
			() => {
				dispatched = true;
				throw new Error("buildAgent must not run while synthesis_locked");
			},
		);
		assert.equal(chatBlocked.status, 409);
		assert.equal(dispatched, false);
	});
});

describe("CL-01 — SessionStructureTab synthesis-lock veil (REQ-003, ADR-002)", () => {
	async function mountChatForVeil(opts: {
		chatId: string;
		kind?: "teach" | "practice";
		initialAdhdMode?: boolean;
		initialMission: MissionState | null;
	}) {
		const React = (await import("react")).default;
		const { act } = await import("react");
		(globalThis as Record<string, unknown>).React = React;
		const { Chat } = await import("../components/chat.tsx");
		const { mountPluginChrome } = await import("./helpers/plugin-chrome.tsx");
		const { planBlocksFor } = await import("../src/core/plan-blocks.ts");
		const { kbdEventForAction: kbdEventForChat } = await import("../src/core/keyboard.ts");

		const tree = {
			nodes: [{ id: "a", title: "Memory Ordering" }],
			edges: [],
			version: 1 as const,
		};
		const usage = {
			input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
		};
		const openingUser = {
			id: "m_open",
			role: "user" as const,
			timestamp: 1,
			content: "LEARNER_SECRET_SENTINEL explain happens-before",
		};
		const probeDoneTurn = [
			{
				id: "m_probe",
				role: "assistant" as const,
				api: "openai-completions",
				provider: "deepseek",
				model: "fixture",
				timestamp: 2,
				stopReason: "toolUse" as const,
				usage,
				content: [
					{ type: "text" as const, text: "Probing done." },
					{ type: "toolCall" as const, id: "call_probe_done", name: "probe_done", arguments: {} as never },
				],
			},
			{
				id: "r_probe_done",
				role: "toolResult" as const,
				toolCallId: "call_probe_done",
				toolName: "probe_done",
				content: [{ type: "text" as const, text: "ok" }],
				details: { ok: true } as never,
				isError: false,
				timestamp: 3,
			},
			{
				id: "m_handoff",
				role: "custom" as const,
				customType: "probe-handoff" as const,
				content: "INTERNAL",
				display: false,
				details: {},
				timestamp: 4,
			},
		];
		const planTurn = [
			{
				id: "m_plan",
				role: "assistant" as const,
				api: "openai-completions",
				provider: "deepseek",
				model: "fixture",
				timestamp: 5,
				stopReason: "toolUse" as const,
				usage,
				content: [
					{ type: "text" as const, text: "Plan ready." },
					{ type: "toolCall" as const, id: "call_plan", name: "plan_init", arguments: { tree } as never },
				],
			},
			{
				id: "r_plan",
				role: "toolResult" as const,
				toolCallId: "call_plan",
				toolName: "plan_init",
				content: [{ type: "text" as const, text: "ok" }],
				details: { ok: true, tree } as never,
				isError: false,
				timestamp: 6,
			},
		];
		const teachTurn = [
			{
				id: "m_teach",
				role: "assistant" as const,
				api: "openai-completions",
				provider: "deepseek",
				model: "fixture",
				timestamp: 7,
				stopReason: "stop" as const,
				usage,
				content: [
					{
						type: "text" as const,
						text: "## HAPPENS_BEFORE_HEADING_SENTINEL\n\nTUTOR_PROSE_SENTINEL explains visibility.",
					},
					{
						type: "toolCall" as const,
						id: "call_quiz",
						name: "quiz",
						arguments: {
							type: "check",
							nodeId: "a",
							question: "QUESTION_SENTINEL?",
							options: [{ label: "A" }, { label: "B" }],
							correctAnswer: "A",
							explanation: "SECRET",
						} as never,
					},
				],
			},
		];
		const messages = [
			openingUser,
			...probeDoneTurn,
			...planTurn,
			...planBlocksFor([openingUser, ...probeDoneTurn], planTurn, tree, [openingUser, ...probeDoneTurn, ...planTurn]),
			...teachTurn,
		];

		let currentMission = opts.initialMission;
		const savedObserver = Object.getOwnPropertyDescriptor(globalThis, "ResizeObserver");
		Object.assign(globalThis, {
			ResizeObserver: class {
				observe() {}
				unobserve() {}
				disconnect() {}
			},
		});

		const fixture = await mountPluginChrome(
			{ activate() {} },
			React.createElement(Chat, {
				chatId: opts.chatId,
				title: "Synthesis Veil Session",
				kind: opts.kind ?? "teach",
				initialMessages: messages,
				initialAdhdMode: opts.initialAdhdMode,
			}),
			{
				pathname: `/chat/${opts.chatId}`,
				prepareDom(dom) {
					const prototype = dom.window.HTMLElement.prototype;
					const saved = [
						[dom.window, "location"],
						[dom.window, "localStorage"],
						[prototype, "getAnimations"],
						[prototype, "offsetWidth"],
						[prototype, "clientHeight"],
						[prototype, "scrollHeight"],
					].map(([object, key]) => ({
						object: object as object,
						key: key as string,
						descriptor: Object.getOwnPropertyDescriptor(object, key as string),
					}));
					const values = new Map<string, string>();
					Object.defineProperty(dom.window, "location", {
						configurable: true,
						value: new URL(`http://fixture/chat/${opts.chatId}`),
					});
					Object.defineProperty(dom.window, "localStorage", {
						configurable: true,
						value: {
							getItem: (key: string) => values.get(key) ?? null,
							setItem: (key: string, value: string) => values.set(key, value),
							removeItem: (key: string) => values.delete(key),
						},
					});
					Object.defineProperty(prototype, "getAnimations", { configurable: true, value: () => [] });
					Object.defineProperty(prototype, "offsetWidth", { configurable: true, get() { return this.clientWidth; } });
					Object.defineProperty(prototype, "clientHeight", { configurable: true, value: 400 });
					Object.defineProperty(prototype, "scrollHeight", { configurable: true, value: 400 });
					return () => {
						for (const { object, key, descriptor } of saved) {
							if (descriptor) Object.defineProperty(object, key, descriptor);
							else Reflect.deleteProperty(object, key);
						}
					};
				},
				fetch: async (input, init) => {
					const url = String(input);
					if (url === "/api/models") return Response.json({ providers: [], models: [], slots: {} });
					if (url === "/api/settings") return Response.json({});
					if (url === `/api/chats/${opts.chatId}`) return Response.json({ id: opts.chatId, messages });
					if (url === `/api/chats/${opts.chatId}/side-chats`) return Response.json({ threads: [] });
					if (url === `/api/jobs?chatId=${opts.chatId}`) return Response.json({ jobs: [], turnInFlight: false });
					if (url.startsWith("/api/graph/")) return Response.json({ covered: 0, total: 0, enabled: false });
					if (url === "/api/stt/local") {
						return Response.json({
							model: { id: "parakeet-v3", label: "Parakeet v3", state: "missing", totalBytes: 600_000_000 },
						});
					}
					if (url === `/api/missions/${opts.chatId}`) {
						if (init?.method === "POST") {
							const body = JSON.parse(String(init.body ?? "{}")) as { action?: string };
							if (body.action === "wrap" && currentMission) {
								currentMission = missionCore.triggerWrapAndRecall(currentMission, Date.now());
							} else if (body.action === "defer_synthesis" && currentMission) {
								currentMission = missionCore.deferMissionSynthesis(currentMission, Date.now());
							}
						}
						return Response.json({ mission: currentMission });
					}
					return Response.json({});
				},
			},
		);

		const cleanup = async () => {
			await fixture.close();
			if (savedObserver) Object.defineProperty(globalThis, "ResizeObserver", savedObserver);
			else Reflect.deleteProperty(globalThis, "ResizeObserver");
		};

		return { fixture, act, kbdEventForChat, cleanup };
	}

	it("Fixture 4: live-veils an already-open SessionStructureTab on synthesis lock, blocks chip/shortcut, and restores cleanly on defer", async () => {
		const now = Date.now();
		const started = missionCore.createMissionState({
			chatId: "veil_live_transition",
			targetText: "Java memory model",
			durationMs: 900_000,
			nowMs: now,
		});
		assert.equal(started.ok, true);

		const env = await mountChatForVeil({
			chatId: "veil_live_transition",
			initialAdhdMode: true,
			initialMission: started.state,
		});
		try {
			const doc = env.fixture.document;
			// Flush initial mission GET effect
			await env.act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 10));
			});

			const chip = doc.querySelector<HTMLButtonElement>('[data-testid="session-structure-chip"]');
			assert.ok(chip, "Structure chip should render for teaching chat");
			assert.equal(chip.disabled, false, "Structure chip should be enabled while mission is active");

			// Open Session Structure while unlocked
			await env.fixture.click(chip);
			const openPanel = doc.querySelector<HTMLElement>("[data-session-structure]");
			assert.ok(openPanel, "SessionStructureTab should mount while unlocked");
			assert.equal(Boolean(doc.querySelector('[data-testid="session-structure-synthesis-veil"]')), false);
			assert.ok(openPanel.textContent?.includes("HAPPENS_BEFORE_HEADING_SENTINEL"));
			assert.ok(openPanel.textContent?.includes("LEARNER_SECRET_SENTINEL"));
			assert.ok(openPanel.textContent?.includes("QUESTION_SENTINEL?"));

			// Transition to synthesis_locked WHILE the tab is already open
			const wrapBtn = Array.from(doc.querySelectorAll("button")).find((btn) =>
				btn.textContent?.includes("Wrap"),
			);
			assert.ok(wrapBtn, "MissionClock Wrap & Recall button should exist");
			await env.fixture.click(wrapBtn);
			await env.act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 10));
			});

			// Chip is disabled, outline unmounted, veil rendered with zero transcript leaks
			assert.equal(chip.disabled, true, "Structure chip must be disabled while synthesisLocked");
			assert.equal(Boolean(doc.querySelector("[data-session-structure]")), false, "SessionStructureTab must unmount when locked");
			const veil = doc.querySelector<HTMLElement>('[data-testid="session-structure-synthesis-veil"]');
			assert.ok(veil, "Synthesis lock veil must render inside the right-panel portal");
			assert.equal(veil.getAttribute("role"), "status");

			const portalEntry = veil.closest("[data-right-panel-entry]") ?? veil;
			const portalText = portalEntry.textContent ?? "";
			assert.equal(portalText.includes("HAPPENS_BEFORE_HEADING_SENTINEL"), false);
			assert.equal(portalText.includes("LEARNER_SECRET_SENTINEL"), false);
			assert.equal(portalText.includes("TUTOR_PROSE_SENTINEL"), false);
			assert.equal(portalText.includes("QUESTION_SENTINEL?"), false);

			// Shortcut must be ignored while synthesisLocked
			const shortcutEvent = new window.Event(env.kbdEventForChat("open-session-structure"), { cancelable: true });
			await env.act(async () => {
				window.dispatchEvent(shortcutEvent);
			});
			assert.equal(shortcutEvent.defaultPrevented, false, "open-session-structure shortcut must be ignored while locked");

			// Explicit defer unlocks both chip and SessionStructureTab
			const deferBtn = doc.querySelector<HTMLButtonElement>('[data-testid="synthesis-defer-button"]');
			assert.ok(deferBtn, "SynthesisGate defer button should render");
			await env.fixture.click(deferBtn);
			await env.act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 10));
			});

			assert.equal(chip.disabled, false, "Structure chip should re-enable after defer");
			assert.equal(Boolean(doc.querySelector('[data-testid="session-structure-synthesis-veil"]')), false);
			const restoredPanel = doc.querySelector<HTMLElement>("[data-session-structure]");
			assert.ok(restoredPanel, "SessionStructureTab should restore after defer");
			assert.ok(restoredPanel.textContent?.includes("HAPPENS_BEFORE_HEADING_SENTINEL"));
		} finally {
			await env.cleanup();
		}
	});

	it("Fixture 5: preserves upstream SessionStructureTab verbatim when initialAdhdMode is false", async () => {
		const env = await mountChatForVeil({
			chatId: "veil_adhd_off",
			initialAdhdMode: false,
			initialMission: null,
		});
		try {
			const doc = env.fixture.document;
			const chip = doc.querySelector<HTMLButtonElement>('[data-testid="session-structure-chip"]');
			assert.ok(chip);
			assert.equal(chip.disabled, false);

			await env.fixture.click(chip);
			const panel = doc.querySelector<HTMLElement>("[data-session-structure]");
			assert.ok(panel, "SessionStructureTab must render normally when adhdMode is false");
			assert.equal(Boolean(doc.querySelector('[data-testid="session-structure-synthesis-veil"]')), false);
			assert.ok(panel.textContent?.includes("HAPPENS_BEFORE_HEADING_SENTINEL"));
		} finally {
			await env.cleanup();
		}
	});

	it("Fixture 6: keeps Structure chip and synthesis veil unmounted in practice sessions regardless of adhdMode", async () => {
		for (const initialAdhdMode of [false, true]) {
			const env = await mountChatForVeil({
				chatId: `veil_practice_${initialAdhdMode}`,
				kind: "practice",
				initialAdhdMode,
				initialMission: null,
			});
			try {
				const doc = env.fixture.document;
				assert.equal(doc.querySelector('[data-testid="session-structure-chip"]'), null);
				assert.equal(doc.querySelector("[data-session-structure]"), null);
				assert.equal(Boolean(doc.querySelector('[data-testid="session-structure-synthesis-veil"]')), false);
			} finally {
				await env.cleanup();
			}
		}
	});

	it("Fixture 7: blocks opening SessionStructureTab via chip click or shortcut when mounted already synthesis_locked", async () => {
		const started = missionCore.createMissionState({
			chatId: "veil_initially_locked",
			targetText: "Volatile semantics",
			durationMs: 900_000,
			nowMs: 1_000,
		});
		assert.equal(started.ok, true);
		const locked = missionCore.triggerWrapAndRecall(started.state, 2_000);

		const env = await mountChatForVeil({
			chatId: "veil_initially_locked",
			initialAdhdMode: true,
			initialMission: locked,
		});
		try {
			const doc = env.fixture.document;
			await env.act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 10));
			});

			const chip = doc.querySelector<HTMLButtonElement>('[data-testid="session-structure-chip"]');
			assert.ok(chip);
			assert.equal(chip.disabled, true, "Structure chip must be disabled on initial synthesis_locked mount");

			await env.fixture.click(chip);
			assert.equal(Boolean(doc.querySelector("[data-session-structure]")), false);

			const shortcutEvent = new window.Event(env.kbdEventForChat("open-session-structure"), { cancelable: true });
			await env.act(async () => {
				window.dispatchEvent(shortcutEvent);
			});
			assert.equal(shortcutEvent.defaultPrevented, false);
			assert.equal(Boolean(doc.querySelector("[data-session-structure]")), false);
		} finally {
			await env.cleanup();
		}
	});
});
