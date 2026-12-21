/**
 * Decoupled Tangent Parking Lot pure domain model (REQ-015, REQ-016, SPEC.md §4.4, BF-05, ADR-004).
 *
 * Strictly decoupled from `side-chats`: parked tangents NEVER enter `toLlmMessages`
 * or `sideConversationEntries`.
 */

export const PARKING_LOT_TITLE_MAX_CHARS = 140;
export const PARKING_LOT_NOTE_MAX_CHARS = 500;

export type ParkedTangentStatus = "parked" | "promoted" | "dismissed";

export interface ParkedTangent {
	id: string; // "tan_<uuid>"
	sourceChatId: string;
	sourceMessageId?: string;
	title: string; // <= 140 chars
	note?: string; // <= 500 chars
	status: ParkedTangentStatus;
	createdAt: string;
	promotedChatId?: string;
}

export interface CreateParkedTangentInput {
	sourceChatId: unknown;
	sourceMessageId?: unknown;
	title: unknown;
	note?: unknown;
}

const VALID_STATUSES = new Set<ParkedTangentStatus>(["parked", "promoted", "dismissed"]);

export function isValidParkingChatId(value: unknown): value is string {
	return typeof value === "string" && /^[A-Za-z0-9_-]+$/.test(value);
}

export function isValidParkedTangent(value: unknown): value is ParkedTangent {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const item = value as Record<string, unknown>;
	if (typeof item.id !== "string" || !item.id.startsWith("tan_") || item.id.length <= 4) return false;
	if (!isValidParkingChatId(item.sourceChatId)) return false;
	if (item.sourceMessageId !== undefined && typeof item.sourceMessageId !== "string") return false;
	if (typeof item.title !== "string" || item.title.trim().length === 0 || item.title.length > PARKING_LOT_TITLE_MAX_CHARS) {
		return false;
	}
	if (item.note !== undefined && (typeof item.note !== "string" || item.note.length > PARKING_LOT_NOTE_MAX_CHARS)) {
		return false;
	}
	if (typeof item.status !== "string" || !VALID_STATUSES.has(item.status as ParkedTangentStatus)) return false;
	if (typeof item.createdAt !== "string" || item.createdAt.length === 0) return false;
	if (item.promotedChatId !== undefined && !isValidParkingChatId(item.promotedChatId)) return false;
	return true;
}

export function createParkedTangent(
	input: CreateParkedTangentInput,
	id: string,
	nowMs: number,
): { ok: true; item: ParkedTangent } | { ok: false; status: 400; error: string } {
	if (!isValidParkingChatId(input.sourceChatId)) {
		return { ok: false, status: 400, error: "Invalid sourceChatId." };
	}
	const rawTitle = typeof input.title === "string" ? input.title.replace(/\s+/g, " ").trim() : "";
	if (rawTitle.length === 0) {
		return { ok: false, status: 400, error: "Tangent title cannot be empty." };
	}
	if (rawTitle.length > PARKING_LOT_TITLE_MAX_CHARS) {
		return {
			ok: false,
			status: 400,
			error: `Tangent title must be at most ${PARKING_LOT_TITLE_MAX_CHARS} characters (got ${rawTitle.length}).`,
		};
	}

	let note: string | undefined;
	if (input.note !== undefined && input.note !== null) {
		if (typeof input.note !== "string") {
			return { ok: false, status: 400, error: "Tangent note must be a string." };
		}
		const trimmedNote = input.note.trim();
		if (trimmedNote.length > PARKING_LOT_NOTE_MAX_CHARS) {
			return {
				ok: false,
				status: 400,
				error: `Tangent note must be at most ${PARKING_LOT_NOTE_MAX_CHARS} characters (got ${trimmedNote.length}).`,
			};
		}
		if (trimmedNote.length > 0) note = trimmedNote;
	}

	let sourceMessageId: string | undefined;
	if (input.sourceMessageId !== undefined && input.sourceMessageId !== null) {
		if (typeof input.sourceMessageId !== "string") {
			return { ok: false, status: 400, error: "sourceMessageId must be a string." };
		}
		const trimmedMsg = input.sourceMessageId.trim();
		if (trimmedMsg.length > 0) sourceMessageId = trimmedMsg;
	}

	if (!Number.isFinite(nowMs)) {
		return { ok: false, status: 400, error: "nowMs must be a finite timestamp." };
	}

	const normalizedId = id.startsWith("tan_") ? id : `tan_${id}`;
	return {
		ok: true,
		item: {
			id: normalizedId,
			sourceChatId: input.sourceChatId,
			...(sourceMessageId ? { sourceMessageId } : {}),
			title: rawTitle,
			...(note ? { note } : {}),
			status: "parked",
			createdAt: new Date(nowMs).toISOString(),
		},
	};
}

export function promoteParkedTangent(item: ParkedTangent, promotedChatId: string): ParkedTangent {
	return {
		...item,
		status: "promoted",
		promotedChatId,
	};
}

export function dismissParkedTangent(item: ParkedTangent): ParkedTangent {
	return {
		...item,
		status: "dismissed",
	};
}
