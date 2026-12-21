import type { FsrsRating, MasterySourceType, OutcomeClass } from "@/src/core";
import { masteryService } from "@/src/server";

const VALID_SOURCES = new Set<MasterySourceType>(["teach", "practice", "synthesis", "flashcard"]);
const VALID_OUTCOMES = new Set<OutcomeClass>([
	"clean",
	"slip",
	"hinted",
	"gap",
	"escape_example",
	"timeout",
]);

export async function POST(request: Request): Promise<Response> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return Response.json({ error: "Invalid JSON request body." }, { status: 400 });
	}
	if (!body || typeof body !== "object" || Array.isArray(body)) {
		return Response.json({ error: "Review payload must be a JSON object." }, { status: 400 });
	}

	const payload = body as Record<string, unknown>;
	const conceptId = typeof payload.conceptId === "string" ? payload.conceptId.trim() : "";
	if (!conceptId) {
		return Response.json({ error: "conceptId must be a non-empty string." }, { status: 400 });
	}

	const rating = payload.rating;
	if (rating !== 1 && rating !== 2 && rating !== 3 && rating !== 4) {
		return Response.json({ error: "rating must be an integer 1, 2, 3, or 4." }, { status: 400 });
	}

	const requestId = typeof payload.requestId === "string" ? payload.requestId.trim() : "";
	if (!requestId) {
		return Response.json({ error: "requestId must be a non-empty string." }, { status: 400 });
	}

	let sourceType: MasterySourceType = "flashcard";
	if (payload.sourceType !== undefined) {
		if (typeof payload.sourceType !== "string" || !VALID_SOURCES.has(payload.sourceType as MasterySourceType)) {
			return Response.json({ error: "Invalid sourceType." }, { status: 400 });
		}
		sourceType = payload.sourceType as MasterySourceType;
	}

	let outcome: OutcomeClass | undefined;
	if (payload.outcome !== undefined) {
		if (typeof payload.outcome !== "string" || !VALID_OUTCOMES.has(payload.outcome as OutcomeClass)) {
			return Response.json({ error: "Invalid outcome." }, { status: 400 });
		}
		outcome = payload.outcome as OutcomeClass;
	}

	let nowMs: number | undefined;
	if (payload.nowMs !== undefined) {
		if (typeof payload.nowMs !== "number" || !Number.isFinite(payload.nowMs)) {
			return Response.json({ error: "nowMs must be a finite epoch-millisecond number." }, { status: 400 });
		}
		nowMs = payload.nowMs;
	}

	const result = await masteryService.recordReview({
		conceptId,
		rating: rating as FsrsRating,
		requestId,
		sourceType,
		outcome,
		label: typeof payload.label === "string" ? payload.label : undefined,
		statement: typeof payload.statement === "string" ? payload.statement : undefined,
		chatId: typeof payload.chatId === "string" ? payload.chatId : undefined,
		nowMs,
	});

	return Response.json({
		ok: true,
		record: result.record,
		deduplicated: result.deduplicated,
	});
}
