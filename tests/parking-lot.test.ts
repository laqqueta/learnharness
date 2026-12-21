import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "lh-parking-lot-test-"));
process.env.LH_DATA_DIR = TMP_DIR;

const { toLlmMessages } = await import("../src/core/native-messages.ts");
const { sideConversationEntries } = await import("../src/core/side-chat.ts");
const { createParkingLotStore } = await import("../src/store/parking-lot.ts");
const { createChat, getChat, missionStore, sideChats, stores } = await import("../src/server/index.ts");
const route = await import("../app/api/parking-lot/route.ts");

function reqJson(url: string, body: unknown, method = "POST"): Request {
	return new Request(url, {
		method,
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

describe("T9 — Decoupled Tangent Parking Lot (REQ-015, REQ-016, BF-05)", () => {
	after(() => {
		fs.rmSync(TMP_DIR, { recursive: true, force: true });
	});

	it("Fixture 1: zero context-pollution invariant — 5 parked tangents never appear in toLlmMessages or sideConversationEntries", async () => {
		const chat = createChat("HashMap collision resolution");
		const initialMsg = {
			id: "msg_user_1",
			role: "user" as const,
			content: [{ type: "text" as const, text: "Why does HashMap treeify at bin length 8?" }],
			timestamp: 1000,
		};
		stores.chatStore.saveMessages(chat.id, [initialMsg]);

		const tangentTokens = [
			"PARKING_LOT_SENTINEL_1_AOT_COMPILATION",
			"PARKING_LOT_SENTINEL_2_ZGC_COLORED_POINTERS",
			"PARKING_LOT_SENTINEL_3_VIRTUAL_THREADS_PINNING",
			"PARKING_LOT_SENTINEL_4_VALUE_TYPES_VALHALLA",
			"PARKING_LOT_SENTINEL_5_INVOKEDYNAMIC_LAMBDAS",
		];

		for (const token of tangentTokens) {
			const res = await route.POST(
				reqJson("http://test/api/parking-lot", {
					sourceChatId: chat.id,
					sourceMessageId: initialMsg.id,
					title: `Investigate ${token}`,
					note: `Parked tangent detail ${token}`,
					nowMs: 2000,
				}),
			);
			assert.equal(res.status, 201);
		}

		// Verify all 5 persisted in parking-lot API
		const listRes = await route.GET(
			new Request(`http://test/api/parking-lot?sourceChatId=${encodeURIComponent(chat.id)}`),
		);
		assert.equal(listRes.status, 200);
		const listed = (await listRes.json()) as { items: Array<{ title: string }> };
		assert.equal(listed.items.length, 5);

		// Verify ZERO parked tangent strings enter toLlmMessages or sideConversationEntries
		const currentChat = getChat(chat.id)!;
		const llmMessages = toLlmMessages(currentChat.messages);
		const sideEntries = sideConversationEntries({
			messages: currentChat.messages,
			sideChats: sideChats.snapshot(chat.id),
		});

		const serializedLlm = JSON.stringify(llmMessages);
		const serializedSide = JSON.stringify(sideEntries);
		for (const token of tangentTokens) {
			assert.equal(
				serializedLlm.includes(token),
				false,
				`toLlmMessages must NOT contain parked tangent ${token}`,
			);
			assert.equal(
				serializedSide.includes(token),
				false,
				`sideConversationEntries must NOT contain parked tangent ${token}`,
			);
		}
		assert.equal(sideEntries.length, 0);
	});

	it("Fixture 2: promoting a parked tangent creates a new chat + 15m mission (promotedChatId) without mutating sourceChatId messages", async () => {
		const sourceChat = createChat("Java Generics Invariance");
		const originalMessages = [
			{
				id: "src_m1",
				role: "user" as const,
				content: [{ type: "text" as const, text: "Why is List<Integer> not a subtype of List<Number>?" }],
				timestamp: 5000,
			},
		];
		stores.chatStore.saveMessages(sourceChat.id, originalMessages);
		const snapshotBefore = JSON.stringify(getChat(sourceChat.id)?.messages);

		const createRes = await route.POST(
			reqJson("http://test/api/parking-lot", {
				sourceChatId: sourceChat.id,
				title: "Deep dive into PECS wildcards",
				note: "Producer extends, consumer super",
				nowMs: 6000,
			}),
		);
		assert.equal(createRes.status, 201);
		const created = (await createRes.json()) as { item: { id: string } };

		const promoteRes = await route.PATCH(
			reqJson(
				"http://test/api/parking-lot",
				{
					id: created.item.id,
					action: "promote",
					mode: "mission_15m",
					nowMs: 7000,
				},
				"PATCH",
			),
		);
		assert.equal(promoteRes.status, 200);
		const promoted = (await promoteRes.json()) as {
			item: { status: string; promotedChatId?: string };
			promotedChatId: string;
		};
		assert.equal(promoted.item.status, "promoted");
		assert.ok(promoted.promotedChatId && promoted.promotedChatId !== sourceChat.id);
		assert.equal(promoted.item.promotedChatId, promoted.promotedChatId);

		// New chat & mission exist
		const newChat = getChat(promoted.promotedChatId);
		assert.ok(newChat, "promoted chat must exist");
		const newMission = missionStore.read(promoted.promotedChatId);
		assert.ok(newMission, "15m mission should be initialized for promoted chat");
		assert.equal(newMission.durationMs, 900_000);
		assert.equal(newMission.targetText, "Deep dive into PECS wildcards");

		// Source chat messages strictly untouched
		const snapshotAfter = JSON.stringify(getChat(sourceChat.id)?.messages);
		assert.equal(snapshotAfter, snapshotBefore, "sourceChatId ChatRecord.messages must not be mutated");
		assert.equal(newChat.settings?.adhdMode, true, "promoted chat inherits adhdMode");

		// P2 regression: double-promoting same tangent is idempotent and never overwrites promotedChatId
		const secondPromoteRes = await route.PATCH(
			reqJson(
				"http://test/api/parking-lot",
				{
					id: created.item.id,
					action: "promote",
					mode: "mission_15m",
					nowMs: 8000,
				},
				"PATCH",
			),
		);
		assert.equal(secondPromoteRes.status, 200);
		const secondPromoted = (await secondPromoteRes.json()) as {
			promotedChatId: string;
			alreadyPromoted?: boolean;
		};
		assert.equal(secondPromoted.alreadyPromoted, true);
		assert.equal(secondPromoted.promotedChatId, promoted.promotedChatId);
	});

	it("Fixture 3: rejects empty or >140-char title with 400 and recovers safely from corrupt JSON with warning", async () => {
		const emptyRes = await route.POST(
			reqJson("http://test/api/parking-lot", {
				sourceChatId: "chat_bounds",
				title: "   ",
				nowMs: 1000,
			}),
		);
		assert.equal(emptyRes.status, 400);

		const tooLongTitle = "a".repeat(141);
		const longRes = await route.POST(
			reqJson("http://test/api/parking-lot", {
				sourceChatId: "chat_bounds",
				title: tooLongTitle,
				nowMs: 1000,
			}),
		);
		assert.equal(longRes.status, 400);

		// Exact 140-char title accepted
		const exactRes = await route.POST(
			reqJson("http://test/api/parking-lot", {
				sourceChatId: "chat_bounds",
				title: "b".repeat(140),
				nowMs: 1000,
			}),
		);
		assert.equal(exactRes.status, 201);

		// Corrupt JSON recovery
		const warnings: string[] = [];
		const corruptFile = path.join(TMP_DIR, "corrupt-parking-lot", "items.json");
		fs.mkdirSync(path.dirname(corruptFile), { recursive: true });
		fs.writeFileSync(corruptFile, "{corrupt json!!!", "utf-8");
		const store = createParkingLotStore(corruptFile, {
			warn: (...args: unknown[]) => warnings.push(args.map(String).join(" ")),
		});
		const recovered = store.readAll();
		assert.deepEqual(recovered.items, []);
		assert.ok(recovered.warning && recovered.warning.length > 0);
		assert.equal(warnings.length, 1);
	});
});
