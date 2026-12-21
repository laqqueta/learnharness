import { randomUUID } from "node:crypto";
import {
	createMissionState,
	createParkedTangent,
	dismissParkedTangent,
	emit,
	MISSION_DURATION_15_MIN_MS,
	promoteParkedTangent,
	titleFromPrompt,
} from "@/src/core";
import { createChat, getChat, missionStore, parkingLotStore, stores } from "@/src/server";

function resolveNowMs(raw: unknown): number {
	if (process.env.NODE_ENV === "test" && typeof raw === "number" && Number.isFinite(raw)) {
		return raw;
	}
	return Date.now();
}

export async function GET(request: Request): Promise<Response> {
	const url = new URL(request.url);
	const sourceChatId = url.searchParams.get("sourceChatId");
	const status = url.searchParams.get("status");

	const { items, warning } = parkingLotStore.readAll();
	const filtered = items.filter((item) => {
		if (sourceChatId && item.sourceChatId !== sourceChatId) return false;
		if (status && item.status !== status) return false;
		return true;
	});

	return Response.json({
		items: filtered,
		...(warning ? { warning } : {}),
	});
}

export async function POST(request: Request): Promise<Response> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return Response.json({ error: "Invalid JSON request body." }, { status: 400 });
	}
	if (!body || typeof body !== "object" || Array.isArray(body)) {
		return Response.json({ error: "Request body must be a JSON object." }, { status: 400 });
	}

	const payload = body as Record<string, unknown>;
	const nowMs = resolveNowMs(payload.nowMs);
	const created = createParkedTangent(
		{
			sourceChatId: payload.sourceChatId,
			sourceMessageId: payload.sourceMessageId,
			title: payload.title,
			note: payload.note,
		},
		`tan_${randomUUID()}`,
		nowMs,
	);
	if (!created.ok) {
		return Response.json({ error: created.error }, { status: created.status });
	}

	return parkingLotStore.withLock(() => {
		const item = parkingLotStore.add(created.item);
		return Response.json({ item }, { status: 201 });
	});
}

export async function PATCH(request: Request): Promise<Response> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return Response.json({ error: "Invalid JSON request body." }, { status: 400 });
	}
	if (!body || typeof body !== "object" || Array.isArray(body)) {
		return Response.json({ error: "Request body must be a JSON object." }, { status: 400 });
	}

	const payload = body as Record<string, unknown>;
	const id = typeof payload.id === "string" ? payload.id.trim() : "";
	const action = typeof payload.action === "string" ? payload.action : "";
	if (!id) {
		return Response.json({ error: "Tangent id is required." }, { status: 400 });
	}
	const nowMs = resolveNowMs(payload.nowMs);

	return parkingLotStore.withLock(() => {
		const { items } = parkingLotStore.readAll();
		const existing = items.find((entry) => entry.id === id);
		if (!existing) {
			return Response.json({ error: "Parked tangent not found." }, { status: 404 });
		}

		if (action === "dismiss") {
			const updated = parkingLotStore.update(id, dismissParkedTangent);
			return Response.json({ item: updated });
		}

		if (action === "promote") {
			// Guard against double-promotion overwriting promotedChatId or promoting dismissed tangents.
			if (existing.status === "promoted" && existing.promotedChatId) {
				return Response.json({
					item: existing,
					promotedChatId: existing.promotedChatId,
					alreadyPromoted: true,
				});
			}
			if (existing.status === "dismissed") {
				return Response.json(
					{ error: "Cannot promote a dismissed tangent." },
					{ status: 409 },
				);
			}
			// Create a completely fresh session/mission without touching sourceChatId's transcript.
			const sourceChat = getChat(existing.sourceChatId);
			const promotedChat = createChat(titleFromPrompt(existing.title));
			stores.chatStore.saveSettings(promotedChat.id, {
				adhdMode: sourceChat?.settings?.adhdMode ?? true,
			});
			const mode = payload.mode === "side_quest_2m" ? "side_quest_2m" : "mission_15m";
			let createdMission = null;
			if (mode === "mission_15m") {
				const mission = createMissionState({
					chatId: promotedChat.id,
					targetText: existing.title,
					durationMs: MISSION_DURATION_15_MIN_MS,
					nowMs,
				});
				if (mission.ok) {
					missionStore.write(mission.state);
					createdMission = mission.state;
					emit("mission-changed", { chatId: promotedChat.id });
				}
			}

			const updated = parkingLotStore.update(id, (item) =>
				promoteParkedTangent(item, promotedChat.id),
			);
			emit("chats-changed", {});
			return Response.json({
				item: updated,
				promotedChatId: promotedChat.id,
				mode,
				...(mode === "side_quest_2m" ? { sideQuestBoundMs: 120_000 } : {}),
				...(createdMission ? { mission: createdMission } : {}),
			});
		}

		return Response.json({ error: `Unsupported parking-lot action: ${action}` }, { status: 400 });
	});
}
