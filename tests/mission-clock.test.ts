import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, describe, it } from "node:test";
import type { MissionClockView, MissionState } from "../src/core/mission.ts";

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "lh-mission-clock-test-"));
process.env.LH_DATA_DIR = TMP_DIR;

const core = await import("../src/core/mission.ts");
const events = await import("../src/core/events.ts");
const { createMissionStore } = await import("../src/store/mission.ts");
const route = await import("../app/api/missions/[chatId]/route.ts");

function reqJson(url: string, body: unknown, method = "POST"): Request {
	return new Request(url, {
		method,
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

describe("T7 — Server-Anchored 15/20-Minute Mission Clock (REQ-012)", () => {
	before(() => {
		fs.mkdirSync(TMP_DIR, { recursive: true });
	});

	after(() => {
		fs.rmSync(TMP_DIR, { recursive: true, force: true });
	});

	it("Fixture 1: accepts only 15m (900_000) or 20m (1_200_000), rejects 90m with 400, and preserves exact remainingMs across pause/resume + reload", async () => {
		const chatId = "mission_fixture_1";
		const ctx = { params: Promise.resolve({ chatId }) };

		// Reject 90 min (5_400_000 ms) with 400
		const badRes = await route.POST(
			reqJson(`http://test/api/missions/${chatId}`, {
				action: "start",
				targetText: "Master Java generics erasure",
				durationMs: 90 * 60_000,
				nowMs: 1_000_000,
			}),
			ctx,
		);
		assert.equal(badRes.status, 400);

		// Reject arbitrary non-allowed duration (10 min) with 400
		const badRes2 = await route.POST(
			reqJson(`http://test/api/missions/${chatId}`, {
				action: "start",
				targetText: "Master Java generics erasure",
				durationMs: 600_000,
				nowMs: 1_000_000,
			}),
			ctx,
		);
		assert.equal(badRes2.status, 400);

		// Start 20 min mission
		const observedEvents: string[] = [];
		const off = events.subscribe((ev) => {
			if (ev.type === "mission-changed") observedEvents.push(ev.chatId);
		});
		try {
			const startRes = await route.POST(
				reqJson(`http://test/api/missions/${chatId}`, {
					action: "start",
					targetText: "Trace HashMap resize invariants",
					durationMs: 1_200_000,
					nowMs: 1_000_000,
				}),
				ctx,
			);
			assert.equal(startRes.status, 201);
			const started = (await startRes.json()) as { mission: MissionState; view: MissionClockView };
			assert.equal(started.mission.durationMs, 1_200_000);
			assert.equal(started.view.remainingMs, 1_200_000);
			assert.equal(started.view.phase, "active");

			// Pause after 5 min (300_000 ms)
			const pauseRes = await route.POST(
				reqJson(`http://test/api/missions/${chatId}`, {
					action: "pause",
					nowMs: 1_300_000,
				}),
				ctx,
			);
			assert.equal(pauseRes.status, 200);
			const paused = (await pauseRes.json()) as { mission: MissionState; view: MissionClockView };
			assert.equal(paused.view.isPaused, true);
			assert.equal(paused.view.remainingMs, 900_000);

			// Reload 10 min later while still paused -> remainingMs must remain exact 900_000 ms (zero drift)
			const reloadPausedRes = await route.GET(
				new Request(`http://test/api/missions/${chatId}?nowMs=1900000`),
				ctx,
			);
			assert.equal(reloadPausedRes.status, 200);
			const reloadedPaused = (await reloadPausedRes.json()) as {
				mission: MissionState;
				view: MissionClockView;
			};
			assert.equal(reloadedPaused.view.remainingMs, 900_000);
			assert.equal(reloadedPaused.view.isPaused, true);

			// Resume at 1_900_000 (pause lasted 600_000 ms)
			const resumeRes = await route.POST(
				reqJson(`http://test/api/missions/${chatId}`, {
					action: "resume",
					nowMs: 1_900_000,
				}),
				ctx,
			);
			assert.equal(resumeRes.status, 200);
			const resumed = (await resumeRes.json()) as { mission: MissionState; view: MissionClockView };
			assert.equal(resumed.mission.accumulatedPauseMs, 600_000);
			assert.equal(resumed.view.isPaused, false);
			assert.equal(resumed.view.remainingMs, 900_000);

			// Simulate browser reload 4 min (240_000 ms) after resume -> exact remaining 660_000 ms
			const reloadAfterRes = await route.GET(
				new Request(`http://test/api/missions/${chatId}?nowMs=2140000`),
				ctx,
			);
			assert.equal(reloadAfterRes.status, 200);
			const reloadedAfter = (await reloadAfterRes.json()) as {
				mission: MissionState;
				view: MissionClockView;
			};
			assert.equal(reloadedAfter.view.remainingMs, 660_000);
			assert.equal(reloadedAfter.view.phase, "active");

			assert.ok(observedEvents.length >= 3, "mission-changed event emitted on start/pause/resume");
		} finally {
			off();
		}
	});

	it("Fixture 2: exact phase transitions (180_000 ms -> wrap_warning; <= 0 -> synthesis_locked with clamped 0 remainingMs)", async () => {
		const chatId = "mission_fixture_2";
		const ctx = { params: Promise.resolve({ chatId }) };

		const startRes = await route.POST(
			reqJson(`http://test/api/missions/${chatId}`, {
				action: "start",
				targetText: "Verify volatile vs synchronized visibility",
				durationMs: 900_000, // 15 min
				nowMs: 10_000,
			}),
			ctx,
		);
		assert.equal(startRes.status, 201);

		// T-3 min + 1 ms (remainingMs = 180_001) -> still active
		const justBeforeWrap = await route.GET(
			new Request(`http://test/api/missions/${chatId}?nowMs=${10_000 + 900_000 - 180_001}`),
			ctx,
		);
		const beforeWrapData = (await justBeforeWrap.json()) as { view: MissionClockView };
		assert.equal(beforeWrapData.view.phase, "active");
		assert.equal(beforeWrapData.view.remainingMs, 180_001);

		// Exactly remainingMs = 180_000 -> wrap_warning
		const wrapRes = await route.GET(
			new Request(`http://test/api/missions/${chatId}?nowMs=${10_000 + 900_000 - 180_000}`),
			ctx,
		);
		const wrapData = (await wrapRes.json()) as { mission: MissionState; view: MissionClockView };
		assert.equal(wrapData.view.remainingMs, 180_000);
		assert.equal(wrapData.view.phase, "wrap_warning");
		assert.equal(wrapData.mission.phase, "wrap_warning");
		assert.equal(wrapData.view.wrapWarning, true);

		// Exactly T=0 -> synthesis_locked with remainingMs === 0
		const lockExactRes = await route.GET(
			new Request(`http://test/api/missions/${chatId}?nowMs=${10_000 + 900_000}`),
			ctx,
		);
		const lockExactData = (await lockExactRes.json()) as { mission: MissionState; view: MissionClockView };
		assert.equal(lockExactData.view.remainingMs, 0);
		assert.equal(lockExactData.view.phase, "synthesis_locked");
		assert.equal(lockExactData.mission.phase, "synthesis_locked");
		assert.equal(lockExactData.view.isLocked, true);

		// Far past T=0 (+500_000 ms overrun) -> remainingMs strictly clamped at 0, NEVER negative
		const overrunRes = await route.GET(
			new Request(`http://test/api/missions/${chatId}?nowMs=${10_000 + 900_000 + 500_000}`),
			ctx,
		);
		const overrunData = (await overrunRes.json()) as { mission: MissionState; view: MissionClockView };
		assert.equal(overrunData.view.remainingMs, 0);
		assert.ok(overrunData.view.remainingMs >= 0, "remainingMs must never be negative");
		assert.equal(overrunData.view.phase, "synthesis_locked");
		assert.equal(overrunData.view.isLocked, true);
	});

	it("Fixture 3: blank target rejected with 400 when no fallback prompt, or auto-seeded via titleFromPrompt when fallback exists", async () => {
		const chatId = "mission_fixture_3";
		const ctx = { params: Promise.resolve({ chatId }) };

		// Blank target with no fallback -> 400
		const blankRes = await route.POST(
			reqJson(`http://test/api/missions/${chatId}`, {
				action: "start",
				targetText: "   ",
				durationMs: 900_000,
				nowMs: 50_000,
			}),
			ctx,
		);
		assert.equal(blankRes.status, 400);

		// Blank target WITH fallbackPrompt -> auto-seeded via titleFromPrompt
		const seededRes = await route.POST(
			reqJson(`http://test/api/missions/${chatId}`, {
				action: "start",
				targetText: "",
				fallbackPrompt: "Explain why Java generic arrays fail to compile at runtime",
				durationMs: 900_000,
				nowMs: 50_000,
			}),
			ctx,
		);
		assert.equal(seededRes.status, 201);
		const seeded = (await seededRes.json()) as { mission: MissionState };
		assert.equal(seeded.mission.targetText, "Explain why Java generic arrays fail to compile at runtime");
	});

	it("store warns explicitly on corrupt JSON sidecar instead of crashing or silently swallowing", () => {
		const warnings: string[] = [];
		const store = createMissionStore(path.join(TMP_DIR, "corrupt-missions"), {
			warn: (...args: unknown[]) => warnings.push(args.map(String).join(" ")),
		});
		fs.mkdirSync(store.directory, { recursive: true });
		fs.writeFileSync(store.filePath("broken_chat"), "{ not valid json", "utf-8");

		const loaded = store.read("broken_chat");
		assert.equal(loaded, null);
		assert.equal(warnings.length, 1);
		assert.match(warnings[0]!, /malformed JSON/i);
	});

	it("P1 regression: explicit extend action upgrades an active 15m mission to 20m and refuses extension once synthesis_locked", async () => {
		const chatId = "mission_extend_chat";
		const ctx = { params: Promise.resolve({ chatId }) };
		const startRes = await route.POST(
			reqJson(`http://test/api/missions/${chatId}`, {
				action: "start",
				targetText: "Trace JVM bytecode",
				durationMs: 900_000,
				nowMs: 1_000,
			}),
			ctx,
		);
		assert.equal(startRes.status, 201);

		const extRes = await route.POST(
			reqJson(`http://test/api/missions/${chatId}`, {
				action: "extend",
				nowMs: 601_000,
			}),
			ctx,
		);
		assert.equal(extRes.status, 200);
		const extended = (await extRes.json()) as { mission: MissionState; view: MissionClockView };
		assert.equal(extended.mission.durationMs, 1_200_000);
		assert.equal(extended.view.remainingMs, 600_000);

		await route.POST(reqJson(`http://test/api/missions/${chatId}`, { action: "wrap", nowMs: 602_000 }), ctx);
		const lockedExt = await route.POST(
			reqJson(`http://test/api/missions/${chatId}`, { action: "extend", nowMs: 603_000 }),
			ctx,
		);
		assert.equal(lockedExt.status, 409);
	});
});
