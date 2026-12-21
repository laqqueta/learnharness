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
