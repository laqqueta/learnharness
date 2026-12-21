import {
	computeMissionClock,
	createMissionState,
	deferMissionSynthesis,
	emit,
	extendMissionDuration,
	markSynthesisPromoted,
	pauseMission,
	resumeMission,
	submitMissionSynthesis,
	syncMissionPhase,
	triggerWrapAndRecall,
	type LhMessage,
	type SynthesisInputMode,
	type SynthesisProposition,
} from "@/src/core";
import { getChat, graphView, isValidMissionChatId, masteryService, missionStore } from "@/src/server";

function firstUserPrompt(messages: readonly LhMessage[] | undefined): string | undefined {
	if (!messages) return undefined;
	for (const msg of messages) {
		if (msg.role !== "user") continue;
		if (typeof msg.content === "string" && msg.content.trim().length > 0) {
			return msg.content;
		}
		if (Array.isArray(msg.content)) {
			const parts = msg.content
				.filter((part): part is { type: "text"; text: string } =>
					typeof part === "object" && part !== null && part.type === "text" && typeof part.text === "string",
				)
				.map((part) => part.text.trim())
				.filter(Boolean);
			if (parts.length > 0) return parts.join(" ");
		}
	}
	return undefined;
}

function parseNowMs(raw: unknown): { ok: true; nowMs: number } | { ok: false; error: string } {
	// Only allow caller-injected clock overrides in test environments so production
	// HTTP callers cannot forge server-anchored mission timestamps (REQ-012).
	if (process.env.NODE_ENV !== "test" || raw === undefined || raw === null) {
		return { ok: true, nowMs: Date.now() };
	}
	const parsed = typeof raw === "number" ? raw : Number(raw);
	if (!Number.isFinite(parsed)) {
		return { ok: false, error: "nowMs must be a finite epoch-millisecond timestamp." };
	}
	return { ok: true, nowMs: parsed };
}

export async function GET(
	request: Request,
	context: { params: Promise<{ chatId: string }> },
): Promise<Response> {
	const { chatId } = await context.params;
	if (!isValidMissionChatId(chatId)) {
		return Response.json({ error: "Invalid chatId." }, { status: 400 });
	}
	const url = new URL(request.url);
	const parsedNow = parseNowMs(url.searchParams.get("nowMs"));
	if (!parsedNow.ok) {
		return Response.json({ error: parsedNow.error }, { status: 400 });
	}
	const nowMs = parsedNow.nowMs;

	return missionStore.withLock(chatId, () => {
		const existing = missionStore.read(chatId);
		if (!existing) {
			return Response.json({ mission: null, view: null });
		}
		const synced = syncMissionPhase(existing, nowMs);
		if (synced.changed) {
			missionStore.write(synced.state);
			emit("mission-changed", { chatId });
		}
		return Response.json({ mission: synced.state, view: synced.view });
	});
}

export async function POST(
	request: Request,
	context: { params: Promise<{ chatId: string }> },
): Promise<Response> {
	const { chatId } = await context.params;
	if (!isValidMissionChatId(chatId)) {
		return Response.json({ error: "Invalid chatId." }, { status: 400 });
	}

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
	const parsedNow = parseNowMs(payload.nowMs);
	if (!parsedNow.ok) {
		return Response.json({ error: parsedNow.error }, { status: 400 });
	}
	const nowMs = parsedNow.nowMs;
	const action = typeof payload.action === "string" ? payload.action : "start";

	return missionStore.withLock(chatId, async () => {
		if (action === "start") {
			const prior = missionStore.read(chatId);
			if (prior && syncMissionPhase(prior, nowMs).view.phase === "synthesis_locked") {
				return Response.json(
					{
						error: "Cannot start a new mission while the current session is synthesis_locked; submit or explicitly defer synthesis first.",
					},
					{ status: 409 },
				);
			}
			const chat = getChat(chatId);
			const fallbackPrompt =
				typeof payload.fallbackPrompt === "string"
					? payload.fallbackPrompt
					: firstUserPrompt(chat?.messages) ?? (chat?.title && chat.title !== "New session" ? chat.title : undefined);
			const created = createMissionState({
				chatId,
				targetText: payload.targetText,
				fallbackPrompt,
				durationMs: payload.durationMs,
				nowMs,
			});
			if (!created.ok) {
				return Response.json({ error: created.error }, { status: created.status });
			}
			missionStore.write(created.state);
			emit("mission-changed", { chatId });
			return Response.json({ mission: created.state, view: created.view }, { status: 201 });
		}

		const existing = missionStore.read(chatId);
		if (!existing) {
			return Response.json({ error: "No active mission for this session." }, { status: 404 });
		}

		if (action === "pause") {
			const next = pauseMission(existing, nowMs);
			missionStore.write(next);
			emit("mission-changed", { chatId });
			return Response.json({ mission: next, view: computeMissionClock(next, nowMs) });
		}

		if (action === "resume") {
			const next = resumeMission(existing, nowMs);
			missionStore.write(next);
			emit("mission-changed", { chatId });
			return Response.json({ mission: next, view: computeMissionClock(next, nowMs) });
		}

		if (action === "wrap") {
			const next = triggerWrapAndRecall(existing, nowMs);
			missionStore.write(next);
			emit("mission-changed", { chatId });
			return Response.json({ mission: next, view: computeMissionClock(next, nowMs) });
		}

		if (action === "extend") {
			const extended = extendMissionDuration(existing, nowMs);
			if (!extended.ok) {
				return Response.json({ error: extended.error }, { status: extended.status });
			}
			missionStore.write(extended.state);
			emit("mission-changed", { chatId });
			return Response.json({ mission: extended.state, view: extended.view });
		}

		if (action === "submit_synthesis") {
			const recallText = typeof payload.recallText === "string" ? payload.recallText : "";
			const rawMode = payload.inputMode;
			const inputMode: SynthesisInputMode =
				rawMode === "stt" || rawMode === "mixed" || rawMode === "text" ? rawMode : "text";
			const planNodeLabels = Array.isArray(payload.planNodeLabels)
				? payload.planNodeLabels.filter((x): x is string => typeof x === "string")
				: [];

			// Read authoritative KG propositions belonging to this session.
			const snapshot = graphView();
			const propositions: SynthesisProposition[] = snapshot.nodes
				.filter((node) => node.provenance.some((p) => p.chatId === chatId))
				.map((node) => ({
					id: node.id,
					name: node.name,
					statement: node.statement,
					aliases: node.aliases,
				}));

			const synced = syncMissionPhase(existing, nowMs).state;
			const submitted = submitMissionSynthesis(synced, {
				recallText,
				inputMode,
				propositions,
				planNodeLabels,
				nowMs,
			});
			if (!submitted.ok) {
				return Response.json({ error: submitted.error }, { status: submitted.status });
			}
			missionStore.write(submitted.state);
			emit("mission-changed", { chatId });
			return Response.json({
				mission: submitted.state,
				view: computeMissionClock(submitted.state, nowMs),
				diff: submitted.diff,
			});
		}

		if (action === "defer_synthesis") {
			const next = deferMissionSynthesis(existing, nowMs);
			missionStore.write(next);
			emit("mission-changed", { chatId });
			return Response.json({ mission: next, view: computeMissionClock(next, nowMs) });
		}

		if (action === "confirm_mastery") {
			if (!existing.synthesis) {
				return Response.json({ error: "No synthesis record available to promote." }, { status: 400 });
			}
			const requestedIds = Array.isArray(payload.conceptIds)
				? payload.conceptIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
				: existing.synthesis.missedConceptIds;
			const nodeById = new Map(graphView().nodes.map((n) => [n.id, n]));
			const promotedConceptIds: string[] = [];

			for (const conceptId of requestedIds) {
				const node = nodeById.get(conceptId);
				await masteryService.recordReview({
					conceptId,
					rating: 1,
					requestId: `synthesis:${chatId}:${existing.startedAtMs}:${conceptId}`,
					sourceType: "synthesis",
					chatId,
					label: node?.name,
					statement: node?.statement,
					graphStatus: node ? "linked" : "local",
					outcome: "gap",
					nowMs,
				});
				promotedConceptIds.push(conceptId);
			}

			const updated = markSynthesisPromoted(existing);
			missionStore.write(updated);
			emit("mission-changed", { chatId });
			return Response.json({
				mission: updated,
				view: computeMissionClock(updated, nowMs),
				promotedConceptIds,
			});
		}

		return Response.json({ error: `Unsupported mission action: ${action}` }, { status: 400 });
	});
}
