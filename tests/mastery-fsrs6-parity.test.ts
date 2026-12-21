import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { createRequire } from "node:module";
import {
	createFsrsSchedule,
	previewFsrsSchedule,
	rateFsrsSchedule,
	type FsrsRating,
	type FsrsSchedule,
} from "../src/core/index.ts";
import { createMasteryStore } from "../src/store/mastery.ts";

const require = createRequire(import.meta.url);
const cjsScheduler = require("../plugins/flashcards/src/scheduler.cjs") as {
	createSchedule(now: number): FsrsSchedule;
	rate(schedule: FsrsSchedule, rating: FsrsRating, now: number, settings?: Record<string, unknown>): FsrsSchedule;
	preview(schedule: FsrsSchedule, now: number, settings?: Record<string, unknown>): Record<FsrsRating, FsrsSchedule>;
};

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-t4-mastery-"));
after(() => {
	fs.rmSync(tmpDir, { recursive: true, force: true });
});

const local = (day: number, hour = 12, minute = 0) => +new Date(2026, 0, day, hour, minute);
const numeric = (s: FsrsSchedule) => [
	s.stability,
	s.difficulty,
	s.elapsed_days,
	s.scheduled_days,
	s.reps,
	s.lapses,
	s.learning_steps,
	s.state,
];

// Exact 6 fixed FSRS-6 fixture tables from plugins/flashcards/tests/scheduler.test.cjs
const FIXTURES: Record<string, number[][]> = {
	new: [
		[0.212, 6.4133, 0, 0, 1, 0, 0, 1],
		[1.2931, 5.11217071, 0, 0, 1, 0, 0, 1],
		[2.3065, 2.11810397, 0, 0, 1, 0, 1, 1],
		[8.2956, 1, 0, 8, 1, 0, 0, 2],
	],
	learning: [
		[0.08335672, 8.80630447, 0, 0, 2, 0, 0, 1],
		[0.14339875, 7.60420977, 0, 0, 2, 0, 0, 1],
		[0.24668919, 6.40211507, 0, 0, 2, 0, 1, 1],
		[0.42437996, 5.20002037, 0, 1, 2, 0, 0, 2],
	],
	review: [
		[1.38863246, 7.02698957, 8, 0, 2, 1, 0, 3],
		[26.70418346, 4.01060897, 8, 27, 2, 0, 0, 2],
		[38.90515015, 1, 8, 39, 2, 0, 0, 2],
		[65.62422648, 1, 8, 66, 2, 0, 0, 2],
	],
	reviewSameDay: [
		[1.18242352, 7.02698957, 0, 0, 2, 1, 0, 3],
		[8.2956, 4.01060897, 0, 8, 2, 0, 0, 2],
		[8.2956, 1, 0, 9, 2, 0, 0, 2],
		[8.2956, 1, 0, 10, 2, 0, 0, 2],
	],
	reviewOneDay: [
		[1.21617837, 7.02698957, 1, 0, 2, 1, 0, 3],
		[11.4165426, 4.01060897, 1, 11, 2, 0, 0, 2],
		[13.48506225, 1, 1, 13, 2, 0, 0, 2],
		[18.01494386, 1, 1, 18, 2, 0, 0, 2],
	],
	relearning: [
		[0.48248377, 9.00802006, 0, 0, 3, 1, 0, 3],
		[0.83001791, 8.01160551, 0, 0, 3, 1, 0, 3],
		[1.42788168, 7.01519095, 0, 1, 3, 1, 0, 2],
		[2.45638806, 6.01877639, 0, 2, 3, 1, 0, 2],
	],
};

describe("T4: Pure Core FSRS-6 Engine & Atomic Single-Writer Mastery Store", () => {
	it("Fixture 1: differential oracle parity — exact 0 diff to 8 decimals across all 6 FSRS-6 fixture tables", () => {
		const initial = createFsrsSchedule(local(1));
		const learning = rateFsrsSchedule(initial, 1, local(1));
		const review = rateFsrsSchedule(initial, 4, local(1));
		const relearning = rateFsrsSchedule(review, 1, local(9));

		const cjsInitial = cjsScheduler.createSchedule(local(1));
		const cjsLearning = cjsScheduler.rate(cjsInitial, 1, local(1));
		const cjsReview = cjsScheduler.rate(cjsInitial, 4, local(1));
		const cjsRelearning = cjsScheduler.rate(cjsReview, 1, local(9));

		const tsSchedules: Record<string, FsrsSchedule> = {
			new: initial,
			learning,
			review,
			reviewSameDay: review,
			reviewOneDay: review,
			relearning,
		};
		const cjsSchedules: Record<string, FsrsSchedule> = {
			new: cjsInitial,
			learning: cjsLearning,
			review: cjsReview,
			reviewSameDay: cjsReview,
			reviewOneDay: cjsReview,
			relearning: cjsRelearning,
		};

		for (const kind of Object.keys(FIXTURES)) {
			const now = local(kind === "reviewOneDay" ? 2 : kind === "review" || kind === "relearning" ? 9 : 1);
			const tsPreview = previewFsrsSchedule(tsSchedules[kind]!, now);
			const cjsPreview = cjsScheduler.preview(cjsSchedules[kind]!, now);

			for (const rating of [1, 2, 3, 4] as const) {
				assert.deepEqual(
					numeric(tsPreview[rating]),
					FIXTURES[kind]![rating - 1],
					`TS FSRS-6 mismatch vs fixture on ${kind} rating=${rating}`,
				);
				assert.deepEqual(
					tsPreview[rating],
					cjsPreview[rating],
					`TS FSRS-6 mismatch vs CJS oracle on ${kind} rating=${rating}`,
				);
				assert.deepEqual(rateFsrsSchedule(tsSchedules[kind]!, rating, now), tsPreview[rating]);
			}
		}
	});

	it("Fixture 2: atomic write, cold-start empty store, and truncated/malformed events.jsonl tail resilience", () => {
		// Cold start on nonexistent directory returns valid empty store
		const coldDir = path.join(tmpDir, "cold-start-does-not-exist");
		const coldStore = createMasteryStore(coldDir);
		const empty = coldStore.readState(local(1));
		assert.equal(empty.version, 1);
		assert.deepEqual(empty.records, {});
		assert.equal(empty.settings.desiredRetention, 0.87);

		// Write valid event, then append truncated corrupt tail line and remove state.json to force rebuild
		const corruptDir = path.join(tmpDir, "corrupt-tail");
		const warnings: string[] = [];
		const store = createMasteryStore(corruptDir, {
			warn: (...args: unknown[]) => warnings.push(args.map(String).join(" ")),
		});

		store.recordEvent({
			version: 1,
			requestId: "req-valid-1",
			kind: "review",
			conceptId: "n_jvm_gc",
			label: "GC Roots",
			statement: "Live objects reachable from GC roots survive collection",
			sourceType: "teach",
			rating: 3,
			outcome: "clean",
			atMs: local(1),
		});

		// Corrupt tail appended to events.jsonl + remove state.json to force event-log replay
		fs.appendFileSync(store.eventsFile, '{"version":1,"requestId":"truncated-tail', "utf-8");
		fs.unlinkSync(store.stateFile);

		const rebuilt = store.readState(local(2));
		assert.ok(rebuilt.records["n_jvm_gc"], "prior valid event must survive truncated tail line");
		assert.equal(rebuilt.records["n_jvm_gc"]!.schedule.reps, 1);
		assert.ok(
			warnings.some((w) => w.includes("skipping malformed/truncated line")),
			`Expected warning for truncated tail line, got: ${JSON.stringify(warnings)}`,
		);
	});

	it("Fixture 3: idempotent requestId dedupe updates reps exactly once on replay", () => {
		const dedupeDir = path.join(tmpDir, "idempotency");
		const store = createMasteryStore(dedupeDir);
		const ev = {
			version: 1 as const,
			requestId: "req-idempotent-42",
			kind: "review" as const,
			conceptId: "n_hashmap",
			label: "HashMap treeify threshold",
			statement: "Bucket converts to red-black tree at 8 nodes when capacity >= 64",
			sourceType: "practice" as const,
			rating: 4 as const,
			outcome: "clean" as const,
			atMs: local(1),
		};

		const first = store.recordEvent(ev);
		assert.equal(first.applied, true);
		assert.equal(first.deduplicated, false);
		assert.equal(first.record?.schedule.reps, 1);

		const second = store.recordEvent(ev);
		assert.equal(second.applied, false);
		assert.equal(second.deduplicated, true);
		assert.equal(second.record?.schedule.reps, 1);
		assert.equal(store.readState(local(1)).records["n_hashmap"]!.schedule.reps, 1);
		assert.equal(store.readEvents().length, 1);
	});
});
