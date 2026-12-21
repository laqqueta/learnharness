/**
 * Shared ADHD Opt-In Pre-Dispatch Gates (T8 Synthesis Veil + T11 Anti-Crutch Guard).
 *
 * Applies strictly to learner-authored inputs (plain text turns, POST /api/chats/[id]/steer,
 * and any learner-authored `role === "user"` messages inside `TurnInput` steer batches)
 * when `adhdMode === true`. Explicitly exempts server-originated wake steers
 * (`subagent-steer`, `subagent-abort`, `probe-handoff`) and leaves `adhdMode === false`
 * completely untouched.
 */

import { evaluateAntiCrutchGate } from "../core/anti-crutch.ts";
import { isChatSendBlockedByMission } from "../core/mission.ts";
import type { ChatRecord } from "../core/contracts/chat.ts";
import type { LhMessage } from "../core/native-messages.ts";
import { missionStore } from "../store/mission.ts";
import { effectiveSettings } from "./stores.ts";

export type AdhdPreDispatchBlock =
	| {
			status: 409;
			body: {
				code: "synthesis_locked";
				error: string;
			};
	  }
	| {
			status: 422;
			body: {
				code: "anti_crutch_hypothesis_required";
				error: string;
				consecutiveDumps: number;
			};
	  };

export class AdhdPreDispatchError extends Error {
	readonly status: 409 | 422;
	readonly body: AdhdPreDispatchBlock["body"];

	constructor(block: AdhdPreDispatchBlock) {
		super(block.body.error);
		this.name = "AdhdPreDispatchError";
		this.status = block.status;
		this.body = block.body;
	}
}

export function isServerOriginWakeSteer(message: LhMessage): boolean {
	return (
		message.role === "custom" &&
		(message.customType === "subagent-steer" ||
			message.customType === "subagent-abort" ||
			message.customType === "probe-handoff")
	);
}

export function isLearnerSteerMessage(message: LhMessage): boolean {
	return message.role === "user";
}

export function extractUserMessageText(message: LhMessage): string {
	if (message.role !== "user") return "";
	if (typeof message.content === "string") return message.content;
	if (Array.isArray(message.content)) {
		return message.content
			.filter(
				(part): part is { type: "text"; text: string } =>
					typeof part === "object" &&
					part !== null &&
					part.type === "text" &&
					typeof part.text === "string",
			)
			.map((part) => part.text)
			.join("\n");
	}
	return "";
}

export function collectPriorUserTexts(
	messages: readonly LhMessage[],
	extraMessages: readonly LhMessage[] = [],
): string[] {
	const seenIds = new Set<string>();
	const combined: LhMessage[] = [];
	for (const m of messages) {
		if (m.id) seenIds.add(m.id);
		combined.push(m);
	}
	for (const m of extraMessages) {
		if (m.id && seenIds.has(m.id)) continue;
		if (m.id) seenIds.add(m.id);
		combined.push(m);
	}
	return combined
		.filter((m) => m.role === "user")
		.map(extractUserMessageText)
		.filter((t) => t.trim().length > 0);
}

export function evaluateAdhdPreDispatchTexts(params: {
	chatId: string;
	record: Pick<ChatRecord, "settings" | "messages">;
	incomingTexts: readonly string[];
	extraPriorMessages?: readonly LhMessage[];
	nowMs?: number;
}): AdhdPreDispatchBlock | null {
	const adhdMode = params.record.settings?.adhdMode ?? effectiveSettings().agent.adhdMode ?? false;
	if (!adhdMode) return null;

	const activeMission = missionStore.read(params.chatId);
	if (isChatSendBlockedByMission(activeMission, params.nowMs ?? Date.now())) {
		return {
			status: 409,
			body: {
				code: "synthesis_locked",
				error: "Mission timer reached 0. Submit or explicitly defer the 3-minute recall gate before sending new messages.",
			},
		};
	}

	const priorUserTexts = collectPriorUserTexts(params.record.messages, params.extraPriorMessages);
	for (const text of params.incomingTexts) {
		const antiCrutch = evaluateAntiCrutchGate({
			currentText: text,
			priorUserTexts,
		});
		if (antiCrutch.blocked) {
			return {
				status: 422,
				body: {
					code: "anti_crutch_hypothesis_required",
					error:
						antiCrutch.prompt ??
						"State your 1-line hypothesis before pasting another raw stack trace.",
					consecutiveDumps: antiCrutch.consecutiveDumps,
				},
			};
		}
		if (text.trim().length > 0) {
			priorUserTexts.push(text);
		}
	}

	return null;
}
