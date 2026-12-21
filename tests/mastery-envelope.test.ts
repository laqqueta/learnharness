import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { MasteryRecord } from "../src/core/index.ts";

// Isolate all mutable stores before loading server & route modules.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-t6-envelope-"));
process.env.LH_DATA_DIR = tmpDir;

const {
	DEFAULT_MASTERY_SETTINGS,
	createFsrsSchedule,
	evaluateRetentionGuardrail,
	rateFsrsSchedule,
	selectDailyQueue,
} = await import("../src/core/index.ts");
const { GET, PUT } = await import("../app/api/mastery/route.ts");
const { POST } = await import("../app/api/mastery/review/route.ts");

after(() => {
	fs.rmSync(tmpDir, { recursive: true, force: true });
});

const DAY = 86_400_000;
const NOW_MS = +new Date(2026, 11, 21, 10, 0, 0); // 2026-12-21 10:00 local

function makeReviewedRecord(
	index: number,
	stabilityDays: number,
	daysSinceLastReview: number,
	scheduledDays: number,
): MasteryRecord {
	const lastReview = NOW_MS - daysSinceLastReview * DAY;
	const due = lastReview + scheduledDays * DAY;
	return {
		conceptId: `n_card_${String(index).padStart(3, "0")}`,
		graphStatus: "linked",
		label: `Concept ${index}`,
		statement: `Core Java/DSA invariant #${index}`,
		schedule: {
			...createFsrsSchedule(lastReview),
			state: 2,
			stability: stabilityDays,
			difficulty: 5.0,
			reps: 3,
			scheduled_days: scheduledDays,
			elapsed_days: daysSinceLastReview,
			due,
			dueDay: "2026-12-01",
			last_review: lastReview,
		},
		slipCount: 0,
		lastOutcome: "clean",
		provenance: [{ sourceType: "practice", at: new Date(lastReview).toISOString() }],
		version: 1,
	};
}

function makeNewRecord(index: number): MasteryRecord {
	return {
		conceptId: `n_new_${String(index).padStart(2, "0")}`,
		graphStatus: "linked",
		label: `New Concept ${index}`,
		statement: `Unseen concept #${index}`,
		schedule: createFsrsSchedule(NOW_MS),
		slipCount: 0,
		lastOutcome: null,
		provenance: [],
		version: 1,
	};
}

describe("T6: ADHD Retention Envelope, Daily Caps, Missed-Week Catch-Up & 5-Min Floor", () => {
	it("Fixture 1: missed-week 150-card backlog capped strictly to dailyReviewCap (15), prioritizes highest risk, preserves FSRS-6 stability without Day-1 wipe", () => {
		const backlog: MasteryRecord[] = [];
		for (let i = 0; i < 150; i++) {
			const overdueBy = 7 + (i % 8); // 7-14 days overdue
			const stability = 2 + (i % 20); // varying stability (lowest stability -> highest lapse risk)
			backlog.push(makeReviewedRecord(i, stability, overdueBy + 5, 5));
		}

		const queue = selectDailyQueue(backlog, { ...DEFAULT_MASTERY_SETTINGS }, NOW_MS);
		assert.equal(queue.mode, "catch_up");
		assert.equal(queue.items.length, 15, "150-card backlog must be strictly capped to dailyReviewCap=15");
		assert.equal(queue.calmDisplayLabel, "Today's 15");
		assert.equal(queue.totalDueHidden, 150);
		assert.equal(queue.catchUpDays, 10);

		// Highest lapse-risk cards come first (monotonically non-increasing lapseRisk)
		for (let i = 1; i < queue.items.length; i++) {
			assert.ok(
				queue.items[i - 1]!.lapseRisk >= queue.items[i]!.lapseRisk,
				"catch-up queue must prioritize highest-risk concepts first",
			);
		}

		// Graceful FSRS-6 elapsed-day stability when passing an overdue card (no Day-1 stability wipe)
		const overdueCard = queue.items[0]!.record;
		const passedAfterGap = rateFsrsSchedule(overdueCard.schedule, 3, NOW_MS, {
			retention: DEFAULT_MASTERY_SETTINGS.desiredRetention,
			dayStart: DEFAULT_MASTERY_SETTINGS.dayStartHour,
		});
		assert.ok(
			passedAfterGap.stability > overdueCard.schedule.stability,
			`Passing after missed week must grow stability gracefully (not reset to Day 1): ${passedAfterGap.stability} vs ${overdueCard.schedule.stability}`,
		);
	});

	it("Fixture 2: retention burnout-cliff guardrail defaults (0.87, 15, 2), warns >=2.17x at 0.95, and rejects out-of-range with HTTP 400", async () => {
		assert.equal(DEFAULT_MASTERY_SETTINGS.desiredRetention, 0.87);
		assert.equal(DEFAULT_MASTERY_SETTINGS.dailyReviewCap, 15);
		assert.equal(DEFAULT_MASTERY_SETTINGS.dailyNewCap, 2);

		const at95 = evaluateRetentionGuardrail(0.95);
		assert.equal(at95.zone, "burnout_cliff");
		assert.ok(at95.workloadMultiplier >= 2.17, `Expected >=2.17x multiplier at 0.95, got ${at95.workloadMultiplier}`);
		assert.ok(at95.warning && at95.warning.includes(at95.workloadMultiplier.toFixed(2)));

		// HTTP PUT with 0.95 succeeds with explicit burnout warning & multiplier
		const put95 = await PUT(
			new Request("http://localhost/api/mastery", {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ desiredRetention: 0.95, nowMs: NOW_MS }),
			}),
		);
		assert.equal(put95.status, 200);
		const put95Json = (await put95.json()) as { warning?: string; workloadMultiplier?: number };
		assert.ok(put95Json.warning && put95Json.workloadMultiplier! >= 2.17);

		// Reset to default 0.87
		const putReset = await PUT(
			new Request("http://localhost/api/mastery", {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ desiredRetention: 0.87, nowMs: NOW_MS }),
			}),
		);
		assert.equal(putReset.status, 200);

		// Out-of-range retention (< 0.70 or > 0.99) and caps (< 1 or > 100) rejected with HTTP 400
		for (const badBody of [
			{ desiredRetention: 0.69 },
			{ desiredRetention: 0.995 },
			{ dailyReviewCap: 0 },
			{ dailyReviewCap: 101 },
			{ dailyNewCap: 0 },
			{ dailyNewCap: 150 },
		]) {
			const res = await PUT(
				new Request("http://localhost/api/mastery", {
					method: "PUT",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(badBody),
				}),
			);
			assert.equal(res.status, 400, `Expected HTTP 400 for ${JSON.stringify(badBody)}, got ${res.status}`);
		}
	});

	it("Fixture 3: 5-minute low-energy floor mode serves 0 new cards and 3–5 high-retrievability (R >= 0.75) items", () => {
		const records: MasteryRecord[] = [];
		// 140 deeply overdue cards (low R < 0.75)
		for (let i = 0; i < 140; i++) {
			records.push(makeReviewedRecord(i, 2, 14, 2));
		}
		// 10 recently strong cards (high R >= 0.75)
		for (let i = 140; i < 150; i++) {
			records.push(makeReviewedRecord(i, 30, 3, 10));
		}
		// 10 unseen new cards
		for (let i = 0; i < 10; i++) {
			records.push(makeNewRecord(i));
		}

		const floor = selectDailyQueue(records, { ...DEFAULT_MASTERY_SETTINGS }, NOW_MS, { mode: "floor" });
		assert.equal(floor.mode, "floor");
		assert.ok(floor.items.length >= 3 && floor.items.length <= 5, `Expected 3-5 floor items, got ${floor.items.length}`);
		assert.equal(floor.items.filter((i) => i.kind === "new").length, 0, "floor mode must serve 0 new cards");
		for (const item of floor.items) {
			assert.ok(item.retrievability >= 0.75, `Expected R >= 0.75 in floor mode, got ${item.retrievability}`);
		}
	});

	it("Fixture 4: cold-start 0-card queue returns { items: [], mode: 'empty' } via pure core and HTTP GET /api/mastery", async () => {
		const empty = selectDailyQueue([], { ...DEFAULT_MASTERY_SETTINGS }, NOW_MS);
		assert.equal(empty.mode, "empty");
		assert.deepEqual(empty.items, []);
		assert.equal(Number.isNaN(empty.catchUpDays), false);

		const res = await GET(new Request(`http://localhost/api/mastery?nowMs=${NOW_MS}`));
		assert.equal(res.status, 200);
		const json = (await res.json()) as {
			queue: { mode: string; items: unknown[] };
			recordsCount: number;
		};
		assert.equal(json.queue.mode, "empty");
		assert.deepEqual(json.queue.items, []);
		assert.equal(json.recordsCount, 0);

		// Also verify POST /api/mastery/review records an idempotent review via HTTP
		const reviewReq = {
			conceptId: "n_http_review",
			rating: 3,
			requestId: "req-http-1",
			sourceType: "flashcard",
			nowMs: NOW_MS,
		};
		const r1 = await POST(
			new Request("http://localhost/api/mastery/review", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(reviewReq),
			}),
		);
		assert.equal(r1.status, 200);
		const r1Json = (await r1.json()) as { ok: boolean; deduplicated: boolean; record: MasteryRecord };
		assert.equal(r1Json.ok, true);
		assert.equal(r1Json.deduplicated, false);
		assert.equal(r1Json.record.schedule.reps, 1);

		// Replay same requestId -> deduplicated: true, reps stays 1
		const r2 = await POST(
			new Request("http://localhost/api/mastery/review", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(reviewReq),
			}),
		);
		const r2Json = (await r2.json()) as { deduplicated: boolean; record: MasteryRecord };
		assert.equal(r2Json.deduplicated, true);
		assert.equal(r2Json.record.schedule.reps, 1);
	});

	it("Fixture 5: single-day burst override (+10 on 2026-12-21) automatically expires at 2026-12-22 dayStartHour", () => {
		const backlog = Array.from({ length: 40 }, (_, i) => makeReviewedRecord(i, 4, 10, 4));
		const settingsWithBurst = {
			...DEFAULT_MASTERY_SETTINGS,
			dayStartHour: 4,
			dailyReviewCap: 15,
			oneDayBurstOverride: { studyDay: "2026-12-21", extraReviews: 10 },
		};

		// On 2026-12-21 10:00 -> burst active (15 + 10 = 25)
		const day1 = +new Date(2026, 11, 21, 10, 0, 0);
		const q1 = selectDailyQueue(backlog, settingsWithBurst, day1);
		assert.equal(q1.burstActive, true);
		assert.equal(q1.effectiveReviewCap, 25);
		assert.equal(q1.items.length, 25);

		// On 2026-12-22 03:59 (before dayStartHour=4) -> still studyDay 2026-12-21, burst active
		const beforeRollover = +new Date(2026, 11, 22, 3, 59, 0);
		const qBefore = selectDailyQueue(backlog, settingsWithBurst, beforeRollover);
		assert.equal(qBefore.burstActive, true);
		assert.equal(qBefore.items.length, 25);

		// At 2026-12-22 04:00 (dayStartHour=4) -> automatically expires back to 15!
		const atRollover = +new Date(2026, 11, 22, 4, 0, 0);
		const qAfter = selectDailyQueue(backlog, settingsWithBurst, atRollover);
		assert.equal(qAfter.burstActive, false);
		assert.equal(qAfter.effectiveReviewCap, 15);
		assert.equal(qAfter.items.length, 15);
	});

	it("HTTP GET /api/mastery enforces cumulative dailyReviewCap across reviews completed earlier the same study day", async () => {
		const studyNow = +new Date(2026, 11, 25, 10, 0, 0);
		// Set dailyReviewCap = 2 so we can verify cap enforcement via HTTP cleanly
		const putCap = await PUT(
			new Request("http://localhost/api/mastery", {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ dailyReviewCap: 2, dailyNewCap: 2, nowMs: studyNow }),
			}),
		);
		assert.equal(putCap.status, 200);

		// Complete 2 reviews on studyNow (fills dailyReviewCap = 2)
		for (const id of ["n_cap_1", "n_cap_2"]) {
			const r = await POST(
				new Request("http://localhost/api/mastery/review", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ conceptId: id, rating: 3, requestId: `req-cap-${id}`, nowMs: studyNow }),
				}),
			);
			assert.equal(r.status, 200);
		}

		// GET /api/mastery on the same study day must return 0 remaining items (daily cap reached)
		const getAfter = await GET(new Request(`http://localhost/api/mastery?nowMs=${studyNow + 60_000}`));
		assert.equal(getAfter.status, 200);
		const json = (await getAfter.json()) as { queue: { items: unknown[] } };
		assert.equal(json.queue.items.length, 0, "GET /api/mastery must honor reviewedTodayCount against dailyReviewCap");
	});
});
