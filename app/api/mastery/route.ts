import { randomUUID } from "node:crypto";
import {
	evaluateRetentionGuardrail,
	selectDailyQueue,
	validateMasterySettingsPatch,
	type QueueMode,
} from "@/src/core";
import { masteryService } from "@/src/server";

export async function GET(request: Request): Promise<Response> {
	const url = new URL(request.url);
	const rawMode = url.searchParams.get("mode") ?? "normal";
	if (rawMode !== "normal" && rawMode !== "floor") {
		return Response.json(
			{ error: 'Invalid mode parameter; expected "normal" or "floor".' },
			{ status: 400 },
		);
	}
	const rawNow = url.searchParams.get("nowMs");
	let nowMs = Date.now();
	if (rawNow !== null) {
		const parsed = Number(rawNow);
		if (!Number.isFinite(parsed)) {
			return Response.json({ error: "nowMs must be a finite epoch-millisecond number." }, { status: 400 });
		}
		nowMs = parsed;
	}

	const state = masteryService.getState(nowMs);
	const records = Object.values(state.records);
	const { reviewedTodayCount, introducedTodayCount } = masteryService.countTodayActivity(nowMs);
	const queue = selectDailyQueue(records, state.settings, nowMs, {
		mode: rawMode as QueueMode,
		reviewedTodayCount,
		introducedTodayCount,
	});
	const guardrail = evaluateRetentionGuardrail(state.settings.desiredRetention);

	return Response.json({
		settings: state.settings,
		queue,
		catchUp: {
			totalDueHidden: queue.totalDueHidden,
			catchUpDays: queue.catchUpDays,
			calmDisplayLabel: queue.calmDisplayLabel,
		},
		recordsCount: records.length,
		...(guardrail.warning
			? { warning: guardrail.warning, workloadMultiplier: guardrail.workloadMultiplier }
			: {}),
	});
}

export async function PUT(request: Request): Promise<Response> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return Response.json({ error: "Invalid JSON request body." }, { status: 400 });
	}
	if (!body || typeof body !== "object" || Array.isArray(body)) {
		return Response.json({ error: "Settings payload must be a JSON object." }, { status: 400 });
	}

	const payload = body as Record<string, unknown>;
	let nowMs = Date.now();
	if (payload.nowMs !== undefined) {
		if (typeof payload.nowMs !== "number" || !Number.isFinite(payload.nowMs)) {
			return Response.json({ error: "nowMs must be a finite epoch-millisecond number." }, { status: 400 });
		}
		nowMs = payload.nowMs;
	}

	const current = masteryService.getState(nowMs);
	const validated = validateMasterySettingsPatch(payload, current.settings);
	if (!validated.ok) {
		return Response.json({ error: validated.error }, { status: validated.status });
	}

	const requestId =
		typeof payload.requestId === "string" && payload.requestId.trim().length > 0
			? payload.requestId.trim()
			: `settings:${randomUUID()}`;
	const updated = masteryService.updateSettings(validated.settings, requestId, nowMs);

	return Response.json({
		settings: updated.settings,
		...(validated.guardrail.warning
			? {
					warning: validated.guardrail.warning,
					workloadMultiplier: validated.guardrail.workloadMultiplier,
				}
			: {}),
	});
}
