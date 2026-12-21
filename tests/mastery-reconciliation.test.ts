import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { createRequire } from "node:module";
import type { LhMessage } from "../src/core/index.ts";

// Isolate all mutable stores before loading server modules.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-t5-reconcile-"));
process.env.LH_DATA_DIR = tmpDir;

const require = createRequire(import.meta.url);
const flashcardsBackend = require("../plugins/flashcards/src/backend.cjs") as {
	activate(ctx: Record<string, unknown>): void;
};

const { createFsrsSchedule } = await import("../src/core/index.ts");
const {
	createMasteryService,
	createMasteryStore,
	deleteChatTracesWithMastery,
	masteryService,
	stores,
} = await import("../src/server/index.ts");

after(() => {
	fs.rmSync(tmpDir, { recursive: true, force: true });
});

function createFlashcardsHarness(
	pluginDataDir: string,
	graphPropositions: Array<{ id: string; name: string; statement: string; provenance: Array<{ chatId: string }> }>,
	service: ReturnType<typeof createMasteryService>,
) {
	const handlers = new Map<string, (input?: Record<string, unknown>) => unknown>();
	const controller = new AbortController();
	const cleanups: Array<() => void> = [];
	const bridge = service.createFlashcardsBridge();

	flashcardsBackend.activate({
		dataDirectory: pluginDataDir,
		signal: controller.signal,
		workers: {
			register: () => () => {},
			start: () => {
				throw new Error("unexpected worker start");
			},
			list: () => [],
			get: () => {
				throw new Error("unexpected worker get");
			},
			subscribe: () => () => {},
			wait: async () => {},
			cancel: () => {},
		},
		learning: {
			graph: () => ({
				propositions: structuredClone(graphPropositions),
				chains: [],
				sessions: { chat_src: "JVM Session" },
				fileSources: {},
			}),
			mastery: bridge,
		},
		inference: {
			catalog: async () => ({ slots: {}, models: [] }),
		},
		events: { emit() {} },
		handle: (name: string, fn: (input?: Record<string, unknown>) => unknown) => handlers.set(name, fn),
		cleanup: (fn: () => void) => cleanups.push(fn),
	});

	return {
		call: (name: string, input: Record<string, unknown> = {}) => {
			const fn = handlers.get(name);
			assert.ok(fn, `Missing flashcards handler: ${name}`);
			return fn(input);
		},
		dispose: () => {
			for (const fn of cleanups.splice(0).reverse()) fn();
			controller.abort();
		},
	};
}

describe("T5: Single-Writer Mastery Reconciliation (Teach, Practice, KG Deletion & Flashcards Bridge)", () => {
	it("Fixture 1: stale KG node deleted without FSRS split-brain — detached with S=12d intact and review succeeds without throwing", async () => {
		const chatId = "chat_jvm_source";
		const nowMs = Date.now();
		const dueYesterdayMs = nowMs - 86_400_000;

		// 1. Create KG node n_jvm1 linked to chat_jvm_source
		stores.graphStore.appendNode({
			id: "n_jvm1",
			name: "JVM Virtual Dispatch",
			statement: "Overridden instance methods dispatch on runtime object class.",
			aliases: [],
			createdAt: new Date(dueYesterdayMs).toISOString(),
			provenance: [{ chatId, messageId: "m1" }],
		});

		// 2. Seed mastery record for n_jvm1 via Practice review with S = 12d (due now)
		const seededSchedule = {
			...createFsrsSchedule(dueYesterdayMs),
			stability: 12,
			difficulty: 4.5,
			reps: 3,
			state: 2 as const,
			scheduled_days: 12,
			due: dueYesterdayMs,
			dueDay: "2020-01-01",
			last_review: dueYesterdayMs - 12 * 86_400_000,
		};
		masteryService.store.recordEvent({
			version: 1,
			requestId: "seed-practice-n_jvm1",
			kind: "migrate_flashcard",
			conceptId: "n_jvm1",
			label: "JVM Virtual Dispatch",
			statement: "Overridden instance methods dispatch on runtime object class.",
			graphStatus: "linked",
			scheduleSnapshot: seededSchedule,
			atMs: dueYesterdayMs,
		});
		assert.equal(masteryService.getRecord("n_jvm1")?.schedule.stability, 12);
		assert.equal(masteryService.getRecord("n_jvm1")?.graphStatus, "linked");

		// 3. Seed matching Flashcards deck/cue for n_jvm1
		const fcDir = path.join(tmpDir, "fc-fixture1");
		fs.mkdirSync(fcDir, { recursive: true });
		fs.writeFileSync(
			path.join(fcDir, "flashcards.json"),
			JSON.stringify({
				version: 1,
				revision: 1,
				settings: { retention: 0.87, learningSteps: [1, 10], relearningSteps: [10], dayStart: 4, fuzz: false, chunkBudget: 4000, modelOverride: null },
				decks: [{ id: "deck_jvm", name: "JVM", newLimit: 2, propositionIds: ["n_jvm1"] }],
				propositions: {
					n_jvm1: {
						id: "n_jvm1",
						name: "JVM Virtual Dispatch",
						statement: "Overridden instance methods dispatch on runtime object class.",
						cues: [{ id: "cue_1", question: "How does invokevirtual resolve methods?", answer: "Runtime class vtable.", deleted: false }],
						schedule: seededSchedule,
						firstReviewedAt: dueYesterdayMs,
						learningCueId: null,
						version: 1,
					},
				},
				reviews: [],
				batches: [],
			}),
			"utf-8",
		);

		// 4. Delete source chat with mode = "delete-nodes"
		const stats = deleteChatTracesWithMastery(chatId, "delete-nodes");
		assert.equal(stats.nodesRemoved, 1);
		assert.equal(stores.graphStore.readNodes().some((n) => n.id === "n_jvm1"), false, "n_jvm1 removed from nodes.jsonl");

		// Mastery record transitions to detached with S = 12d intact
		const detachedRecord = masteryService.getRecord("n_jvm1");
		assert.ok(detachedRecord);
		assert.equal(detachedRecord!.graphStatus, "detached");
		assert.equal(detachedRecord!.schedule.stability, 12);

		// 5. Subsequent Flashcards review on detached n_jvm1 succeeds without throwing 'The proposition is no longer in the graph.'
		const fc = createFlashcardsHarness(fcDir, [], masteryService);
		try {
			const next = fc.call("next-review", {}) as { ticket: { id: string; propositionId: string } | null };
			assert.ok(next.ticket, "detached proposition must still produce a review ticket");
			assert.equal(next.ticket!.propositionId, "n_jvm1");
			fc.call("reveal-review", { ticketId: next.ticket!.id });
			const rated = fc.call("rate-review", {
				ticketId: next.ticket!.id,
				rating: 3,
				requestId: "req-detached-review-1",
			}) as { ok: boolean };
			assert.equal(rated.ok, true);
			assert.equal(masteryService.getRecord("n_jvm1")!.schedule.reps, 4);
			assert.equal(masteryService.getRecord("n_jvm1")!.graphStatus, "detached");
		} finally {
			fc.dispose();
		}
	});

	it("Fixture 2: cross-surface single-writer reconciliation — Teach -> Practice conclude -> Flashcards review yields monotonic reps 1 -> 2 -> 3", () => {
		const isoDir = path.join(tmpDir, "cross-surface");
		const service = createMasteryService(createMasteryStore(path.join(isoDir, "mastery")));
		const conceptId = "n_generics_erasure";
		const t0 = Date.now() - 3 * 86_400_000;

		// Surface 1: Teach graded quiz using real production shape (nodeId on assistant toolCall, buildAnswer details without nodeId)
		const teachMsgs = [
			{
				id: "asst_teach_1",
				role: "assistant",
				content: [
					{
						type: "toolCall",
						id: "call_quiz_1",
						name: "quiz",
						arguments: { type: "check", nodeId: conceptId, question: "What does List<String> erase to?" },
					},
				],
				stopReason: "toolUse",
				timestamp: t0,
			},
			{
				id: "tr_teach_1",
				role: "toolResult",
				toolCallId: "call_quiz_1",
				toolName: "quiz",
				isError: false,
				content: [{ type: "text", text: "Answered" }],
				details: { kind: "quiz", correct: true, dontKnow: false, answers: [] },
				timestamp: t0,
			},
		] as unknown as LhMessage[];
		const teachRes = service.recordTurnOutcomesFromTranscript("chat_teach_1", "teach", teachMsgs, t0);
		assert.equal(teachRes.recorded, 1);
		assert.equal(service.getRecord(conceptId)?.schedule.reps, 1);

		// Surface 2: Practice problem + conclude
		const practiceMsgs = [
			{
				id: "asst_p1",
				role: "assistant",
				content: [
					{
						type: "toolCall",
						id: "call_prob_1",
						name: "problem",
						arguments: { statement: "Erasure check", mode: "recall", target: [conceptId], modelSolution: "Object" },
					},
				],
				stopReason: "toolUse",
				timestamp: t0 + 86_400_000,
			},
			{
				id: "tr_prob_1",
				role: "toolResult",
				toolCallId: "call_prob_1",
				toolName: "problem",
				isError: false,
				content: [{ type: "text", text: "posed" }],
				timestamp: t0 + 86_400_000,
			},
			{
				id: "asst_c1",
				role: "assistant",
				content: [
					{
						type: "toolCall",
						id: "call_conc_1",
						name: "conclude",
						arguments: { outcome: "solved", verdict: "Correctly identified raw bridge method." },
					},
				],
				stopReason: "toolUse",
				timestamp: t0 + 86_400_000 + 1000,
			},
			{
				id: "tr_conc_1",
				role: "toolResult",
				toolCallId: "call_conc_1",
				toolName: "conclude",
				isError: false,
				content: [{ type: "text", text: "END YOUR TURN" }],
				timestamp: t0 + 86_400_000 + 1000,
			},
		] as unknown as LhMessage[];
		const pracRes = service.recordTurnOutcomesFromTranscript("chat_prac_1", "practice", practiceMsgs, t0 + 86_400_000 + 1000);
		assert.equal(pracRes.recorded, 1);
		assert.equal(service.getRecord(conceptId)?.schedule.reps, 2);

		// Make card due now for Flashcards review
		const currentState = service.getState();
		currentState.records[conceptId]!.schedule.due = Date.now() - 60_000;
		currentState.records[conceptId]!.schedule.dueDay = "2020-01-01";
		service.store.writeState(currentState);

		// Surface 3: Flashcards review routed through host mastery bridge
		const fcDir = path.join(isoDir, "fc");
		fs.mkdirSync(fcDir, { recursive: true });
		fs.writeFileSync(
			path.join(fcDir, "flashcards.json"),
			JSON.stringify({
				version: 1,
				revision: 1,
				settings: { retention: 0.87, learningSteps: [1, 10], relearningSteps: [10], dayStart: 4, fuzz: false, chunkBudget: 4000, modelOverride: null },
				decks: [{ id: "deck_gen", name: "Generics", newLimit: 2, propositionIds: [conceptId] }],
				propositions: {
					[conceptId]: {
						id: conceptId,
						name: "Type Erasure",
						statement: "Generic type parameters are erased to bounds at compile time.",
						cues: [{ id: "cue_gen_1", question: "What does List<String> erase to?", answer: "Raw List.", deleted: false }],
						schedule: createFsrsSchedule(t0),
						firstReviewedAt: t0,
						learningCueId: null,
						version: 1,
					},
				},
				reviews: [],
				batches: [],
			}),
			"utf-8",
		);

		const fc = createFlashcardsHarness(
			fcDir,
			[{ id: conceptId, name: "Type Erasure", statement: "Generic type parameters erase.", provenance: [{ chatId: "chat_teach_1" }] }],
			service,
		);
		try {
			const next = fc.call("next-review", {}) as { ticket: { id: string } | null };
			assert.ok(next.ticket);
			fc.call("reveal-review", { ticketId: next.ticket!.id });
			fc.call("rate-review", { ticketId: next.ticket!.id, rating: 3, requestId: "req-fc-surface-3" });
		} finally {
			fc.dispose();
		}

		// Verify single authoritative monotonic reps 1 -> 2 -> 3 in data/mastery/state.json
		const finalRecord = service.getRecord(conceptId);
		assert.ok(finalRecord);
		assert.equal(finalRecord!.schedule.reps, 3);
		const sources = finalRecord!.provenance.map((p) => p.sourceType);
		assert.deepEqual(sources, ["teach", "practice", "flashcard"]);
	});

	it("Fixture 3: legacy flashcards.json migration idempotency — running twice imports once with zero duplicate events", () => {
		const isoDir = path.join(tmpDir, "migration-idempotent");
		const service = createMasteryService(createMasteryStore(path.join(isoDir, "mastery")));
		const legacyPath = path.join(isoDir, "legacy-flashcards.json");
		fs.mkdirSync(isoDir, { recursive: true });
		const t0 = Date.UTC(2026, 5, 1, 12, 0, 0);
		fs.writeFileSync(
			legacyPath,
			JSON.stringify({
				version: 1,
				revision: 2,
				settings: { retention: 0.9, dayStart: 4 },
				decks: [],
				propositions: {
					n_legacy_1: {
						id: "n_legacy_1",
						name: "Stack vs Heap",
						statement: "Primitive locals live on stack frames; objects allocate on heap.",
						schedule: { ...createFsrsSchedule(t0), stability: 9.5, difficulty: 4.1, reps: 4, state: 2, last_review: t0 },
					},
					"local:manual-1": {
						id: "local:manual-1",
						origin: "manual",
						name: "Volatile Visibility",
						statement: "volatile establishes happens-before between write and subsequent read.",
						schedule: { ...createFsrsSchedule(t0), stability: 5.2, difficulty: 5.0, reps: 2, state: 2, last_review: t0 },
					},
				},
				reviews: [],
				batches: [],
			}),
			"utf-8",
		);

		const run1 = service.migrateLegacyFlashcards(legacyPath, t0);
		assert.equal(run1.imported, 2);
		assert.equal(run1.skipped, 0);
		assert.equal(service.store.readEvents().length, 2);
		assert.equal(service.getRecord("n_legacy_1")?.schedule.stability, 9.5);
		assert.equal(service.getRecord("local:manual-1")?.graphStatus, "local");

		const run2 = service.migrateLegacyFlashcards(legacyPath, t0 + 1000);
		assert.equal(run2.imported, 0);
		assert.equal(run2.skipped, 2);
		assert.equal(service.store.readEvents().length, 2, "second migration must append zero duplicate events");
	});

	it("Fixture 4: concurrent per-concept serialization — parallel ratings serialize cleanly without lost updates", async () => {
		const isoDir = path.join(tmpDir, "concurrent-concept");
		const service = createMasteryService(createMasteryStore(path.join(isoDir, "mastery")));
		const baseMs = Date.UTC(2026, 6, 1, 12, 0, 0);

		const results = await Promise.all([
			service.recordReview({
				conceptId: "n_concurrent",
				rating: 3,
				requestId: "req-conc-1",
				sourceType: "teach",
				nowMs: baseMs,
			}),
			service.recordReview({
				conceptId: "n_concurrent",
				rating: 4,
				requestId: "req-conc-2",
				sourceType: "practice",
				nowMs: baseMs + 60_000,
			}),
			service.recordReview({
				conceptId: "n_concurrent",
				rating: 3,
				requestId: "req-conc-3",
				sourceType: "flashcard",
				nowMs: baseMs + 120_000,
			}),
		]);

		assert.equal(results.every((r) => r.applied), true);
		const finalRecord = service.getRecord("n_concurrent");
		assert.ok(finalRecord);
		assert.equal(finalRecord!.schedule.reps, 3, "all 3 concurrent reviews must be preserved without lost updates");
		assert.equal(finalRecord!.provenance.length, 3);
		assert.equal(service.store.readEvents().length, 3);
	});

	it("Practice conclude outcome mapping: solvedWithHints records hinted (no lapse) and dismissed is skipped", () => {
		const isoDir = path.join(tmpDir, "practice-outcome-mapping");
		const service = createMasteryService(createMasteryStore(path.join(isoDir, "mastery")));
		const t0 = Date.UTC(2026, 7, 1, 12, 0, 0);

		const msgs = [
			{
				id: "a1",
				role: "assistant",
				content: [{ type: "toolCall", id: "p1", name: "problem", arguments: { target: ["n_hinted"], modelSolution: "x" } }],
				stopReason: "toolUse",
				timestamp: t0,
			},
			{ id: "r1", role: "toolResult", toolCallId: "p1", toolName: "problem", isError: false, content: [], timestamp: t0 },
			{
				id: "a2",
				role: "assistant",
				content: [{ type: "toolCall", id: "c1", name: "conclude", arguments: { outcome: "solvedWithHints", verdict: "Solved with H2 pinpoint." } }],
				stopReason: "toolUse",
				timestamp: t0 + 1000,
			},
			{ id: "r2", role: "toolResult", toolCallId: "c1", toolName: "conclude", isError: false, content: [], timestamp: t0 + 1000 },
			{
				id: "a3",
				role: "assistant",
				content: [{ type: "toolCall", id: "p2", name: "problem", arguments: { target: ["n_dismissed"], modelSolution: "y" } }],
				stopReason: "toolUse",
				timestamp: t0 + 2000,
			},
			{ id: "r3", role: "toolResult", toolCallId: "p2", toolName: "problem", isError: false, content: [], timestamp: t0 + 2000 },
			{
				id: "a4",
				role: "assistant",
				content: [{ type: "toolCall", id: "c2", name: "conclude", arguments: { outcome: "dismissed", verdict: "Learner dismissed." } }],
				stopReason: "toolUse",
				timestamp: t0 + 3000,
			},
			{ id: "r4", role: "toolResult", toolCallId: "c2", toolName: "conclude", isError: false, content: [], timestamp: t0 + 3000 },
		] as unknown as LhMessage[];

		const res = service.recordTurnOutcomesFromTranscript("chat_prac_outcomes", "practice", msgs, t0 + 4000);
		assert.equal(res.recorded, 1);
		const hintedRec = service.getRecord("n_hinted");
		assert.ok(hintedRec);
		assert.equal(hintedRec!.lastOutcome, "hinted");
		assert.equal(hintedRec!.schedule.lapses, 0);
		assert.equal(service.getRecord("n_dismissed"), null, "dismissed problems must not penalize mastery");
	});

	it("P2 #7: Flashcards view, counts, statistics, queue, ticket invalidation, and rate-review follow mastery dayStartHour & desiredRetention", (t) => {
		const isoDir = path.join(tmpDir, "p2-7-settings-parity");
		const service = createMasteryService(createMasteryStore(path.join(isoDir, "mastery")));
		const tIntro = +new Date(2026, 5, 15, 2, 0, 0); // 02:00 local: study day 2026-06-14 under both dayStart=4 and dayStart=10
		let now = +new Date(2026, 5, 15, 6, 0, 0); // 06:00 local: 2026-06-15 under legacy dayStart=4, still 2026-06-14 under mastery dayStartHour=10
		t.mock.method(Date, "now", () => now);

		const state1 = service.updateSettings({ desiredRetention: 0.86, dayStartHour: 10 }, "req-p2-7-settings-1", tIntro);
		assert.equal(state1.settings.dayStartHour, 10);
		assert.equal(state1.settings.desiredRetention, 0.86);

		const seededSchedule = {
			...createFsrsSchedule(tIntro - 10 * 86_400_000),
			stability: 10,
			difficulty: 5,
			reps: 2,
			state: 2 as const,
			scheduled_days: 10,
			due: +new Date(2026, 5, 15, 10, 0, 0),
			dueDay: "2026-06-15",
			last_review: tIntro - 10 * 86_400_000,
		};
		service.store.recordEvent({
			version: 1,
			requestId: "seed-p2-7-n1",
			kind: "migrate_flashcard",
			conceptId: "n_p2_7",
			label: "Day Boundary Check",
			statement: "Study day rolls over at mastery dayStartHour.",
			graphStatus: "linked",
			scheduleSnapshot: seededSchedule,
			atMs: tIntro - 10 * 86_400_000,
		});

		const fcDir = path.join(isoDir, "fc");
		fs.mkdirSync(fcDir, { recursive: true });
		fs.writeFileSync(
			path.join(fcDir, "flashcards.json"),
			JSON.stringify({
				version: 1,
				revision: 1,
				// Legacy settings intentionally diverge from mastery (retention 0.90 vs 0.86, dayStart 4 vs 10)
				settings: { retention: 0.9, learningSteps: [1, 10], relearningSteps: [10], dayStart: 4, fuzz: false, chunkBudget: 4000, modelOverride: null },
				decks: [{ id: "deck_p2_7", name: "Boundaries", newLimit: 2, propositionIds: ["n_p2_7"] }],
				propositions: {
					n_p2_7: {
						id: "n_p2_7",
						origin: "graph",
						name: "Day Boundary Check",
						statement: "Study day rolls over at mastery dayStartHour.",
						cues: [{ id: "cue_p2_7", question: "When does study day roll over?", answer: "At dayStartHour.", deleted: false }],
						schedule: seededSchedule,
						firstReviewedAt: tIntro - 10 * 86_400_000,
						learningCueId: null,
						version: 1,
					},
				},
				reviews: [
					{
						id: "rev_prev_night",
						requestId: "req_prev_night",
						ticketId: "t_prev",
						propositionId: "n_other",
						cueId: "c_other",
						rating: 3,
						at: tIntro,
						before: createFsrsSchedule(tIntro),
						after: createFsrsSchedule(tIntro),
						introduced: true,
						deckIds: ["deck_p2_7"],
						settings: { retention: 0.9, dayStart: 4 },
					},
				],
				batches: [],
			}),
			"utf-8",
		);

		const fc = createFlashcardsHarness(
			fcDir,
			[{ id: "n_p2_7", name: "Day Boundary Check", statement: "Study day rolls over at mastery dayStartHour.", provenance: [{ chatId: "chat_src" }] }],
			service,
		);
		try {
			// At 06:00 local with mastery dayStartHour=10: still study day 2026-06-14
			const earlyState = fc.call("get-state", {}) as {
				settings: { retention: number; dayStart: number };
				decks: Array<{ id: string; due: number; newToday: number }>;
				statistics: { due: Array<{ day: string | null; count: number }> };
			};
			assert.equal(earlyState.settings.dayStart, 10);
			assert.equal(earlyState.settings.retention, 0.86);
			assert.equal(earlyState.decks[0]!.due, 0, "dueDay 2026-06-15 must not be due at 06:00 when mastery dayStartHour=10");
			assert.equal(earlyState.decks[0]!.newToday, 1, "02:00 intro belongs to study day 2026-06-14 under dayStartHour=10");
			assert.equal(earlyState.statistics.due[1]!.day, "2026-06-14");
			assert.equal(earlyState.statistics.due[1]!.count, 0);
			assert.equal((fc.call("next-review", {}) as { ticket: unknown }).ticket, null);

			// Advance past 10:00 local -> study day 2026-06-15 begins
			now = +new Date(2026, 5, 15, 10, 30, 0);
			const dueState = fc.call("get-state", {}) as {
				decks: Array<{ id: string; due: number; newToday: number }>;
				statistics: { due: Array<{ day: string | null; count: number }> };
			};
			assert.equal(dueState.decks[0]!.due, 1);
			assert.equal(dueState.decks[0]!.newToday, 0);
			assert.equal(dueState.statistics.due[1]!.day, "2026-06-15");
			assert.equal(dueState.statistics.due[1]!.count, 1);

			const { ticket } = fc.call("next-review", {}) as { ticket: { id: string; propositionId: string } | null };
			assert.ok(ticket);
			assert.equal(ticket!.propositionId, "n_p2_7");

			// Mutating mastery desiredRetention must invalidate the open Flashcards review ticket
			const state2 = service.updateSettings({ desiredRetention: 0.85 }, "req-p2-7-settings-2", now);
			assert.equal(state2.settings.desiredRetention, 0.85);
			assert.throws(
				() => fc.call("reveal-review", { ticketId: ticket!.id }),
				/This review changed elsewhere/,
			);

			// Reloading ticket under new retention succeeds and records effective settings in review history
			const next = fc.call("next-review", {}) as { ticket: { id: string } | null };
			assert.ok(next.ticket);
			fc.call("reveal-review", { ticketId: next.ticket!.id });
			const rated = fc.call("rate-review", { ticketId: next.ticket!.id, rating: 3, requestId: "req-p2-7-rate-1" }) as { ok: boolean };
			assert.equal(rated.ok, true);
			const disk = JSON.parse(fs.readFileSync(path.join(fcDir, "flashcards.json"), "utf-8")) as {
				reviews: Array<{ requestId: string; settings: { retention: number; dayStart: number } }>;
			};
			const savedReview = disk.reviews.find((r) => r.requestId === "req-p2-7-rate-1");
			assert.ok(savedReview);
			assert.equal(savedReview!.settings.retention, 0.85);
			assert.equal(savedReview!.settings.dayStart, 10);
		} finally {
			fc.dispose();
		}
	});
});
