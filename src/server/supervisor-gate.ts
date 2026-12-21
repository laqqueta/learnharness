/**
 * Buffer-Then-Release Policy Gate for all providers (Pi, Claude Code CLI,
 * ChatGPT bridge, and Antigravity ACP) at the `runPiTurn` boundary (ADR-002,
 * REQ-003, REQ-004, REQ-005).
 */

import { createHash } from "node:crypto";
import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { HintRung } from "../core/supervisor/fsm.ts";
import {
	applyFallbackRedaction,
	evaluatePolicyGate,
	type PolicyCheckResult,
	type PolicyViolation,
} from "../core/supervisor/policy-gate.ts";

export interface SupervisorGateTelemetry {
	chatId: string;
	rungCeiling: HintRung;
	turnIndex: number;
	revisionAttempted: boolean;
	fallbackApplied: boolean;
	refusalRecovered: boolean;
	violations: readonly PolicyViolation[];
}

export interface SupervisorGateOptions {
	chatId: string;
	enabled: boolean;
	adhdMode: boolean;
	rungCeiling: HintRung;
	modelSolution?: string;
	forbiddenTokens?: readonly string[];
	turnIndex: number;
	onTelemetry?: (telemetry: SupervisorGateTelemetry) => void;
}

export interface SupervisorTurnGate {
	readonly enabled: boolean;
	readonly chatId: string;
	readonly rungCeiling: HintRung;
	readonly adhdMode: boolean;
	readonly modelSolution?: string;
	readonly forbiddenTokens?: readonly string[];
	readonly turnIndex: number;
	/** Strip learner-facing `text` blocks during streaming updates while keeping `thinking` & `toolCall` live. */
	filterUpdateMessage(message: AgentMessage): { message: AgentMessage; hasVisibleBlocks: boolean };
	/** Evaluate finalized assistant prose at `message_end`. Returns null if no prose needs gating. */
	evaluateMessage(message: AgentMessage): { prose: string; check: PolicyCheckResult } | null;
	/** Build Principle-4 single auto-revision prompt on failure #1. */
	revisionPrompt(violations: readonly PolicyViolation[]): string;
	/** Deterministically redact/truncate violating assistant prose on failure #2 or provider refusal. */
	redactMessage(message: AgentMessage, violations: readonly PolicyViolation[]): AgentMessage;
	/** Record gate telemetry. */
	reportTelemetry(telemetry: SupervisorGateTelemetry): void;
}

export function hashCommitment(modelSolution: string): string {
	return createHash("sha256").update(modelSolution, "utf-8").digest("hex");
}

export function buildRevisionPrompt(
	violations: readonly PolicyViolation[],
	rungCeiling: HintRung,
): string {
	const summary = violations.map((v) => `${v.code} (${v.detail})`).join("; ");
	return [
		`[SUPERVISOR POLICY REVISION REQUIRED — RUNG CEILING ${rungCeiling}]`,
		`Your previous draft violated: ${summary}.`,
		"Revise your draft in one concise reply: <=125 prose words (fenced code blocks exempt), <=1 actionable question, separate any verdict and action with a blank line, zero flattery openers, and do not reveal the solution.",
	].join("\n");
}

export function extractAssistantProse(message: AgentMessage): string {
	const m = message as { role?: string; content?: unknown };
	if (m.role !== "assistant" || !Array.isArray(m.content)) return "";
	const parts: string[] = [];
	for (const block of m.content) {
		if (
			block &&
			typeof block === "object" &&
			(block as { type?: unknown }).type === "text" &&
			typeof (block as { text?: unknown }).text === "string"
		) {
			parts.push((block as { text: string }).text);
		}
	}
	return parts.join("\n").trim();
}

export function replaceAssistantProse(message: AgentMessage, nextText: string): AgentMessage {
	const m = message as { role?: string; content?: unknown };
	if (m.role !== "assistant" || !Array.isArray(m.content)) return message;
	const nonText = m.content.filter(
		(block) => !(block && typeof block === "object" && (block as { type?: unknown }).type === "text"),
	);
	return {
		...message,
		content: [...nonText, { type: "text", text: nextText }],
	} as AgentMessage;
}

export function stripAssistantTextForBuffer(message: AgentMessage): {
	message: AgentMessage;
	hasVisibleBlocks: boolean;
} {
	const m = message as { role?: string; content?: unknown };
	if (m.role !== "assistant" || !Array.isArray(m.content)) {
		return { message, hasVisibleBlocks: true };
	}
	const filtered = m.content.filter(
		(block) => !(block && typeof block === "object" && (block as { type?: unknown }).type === "text"),
	);
	return {
		message: { ...message, content: filtered } as AgentMessage,
		hasVisibleBlocks: filtered.length > 0,
	};
}

export function createSupervisorGate(options: SupervisorGateOptions): SupervisorTurnGate {
	return {
		enabled: options.enabled,
		chatId: options.chatId,
		rungCeiling: options.rungCeiling,
		adhdMode: options.adhdMode,
		modelSolution: options.modelSolution,
		forbiddenTokens: options.forbiddenTokens,
		turnIndex: options.turnIndex,
		filterUpdateMessage(message: AgentMessage) {
			if (!options.enabled) return { message, hasVisibleBlocks: true };
			return stripAssistantTextForBuffer(message);
		},
		evaluateMessage(message: AgentMessage) {
			if (!options.enabled) return null;
			const m = message as { role?: string; stopReason?: string };
			if (m.role !== "assistant") return null;
			if (m.stopReason === "aborted" || m.stopReason === "error") return null;
			const prose = extractAssistantProse(message);
			if (prose.length === 0) return null;
			const check = evaluatePolicyGate({
				draftText: prose,
				rungCeiling: options.rungCeiling,
				modelSolution: options.modelSolution,
				forbiddenTokens: options.forbiddenTokens,
				turnIndex: options.turnIndex,
				adhdMode: options.adhdMode,
			});
			return { prose, check };
		},
		revisionPrompt(violations: readonly PolicyViolation[]) {
			return buildRevisionPrompt(violations, options.rungCeiling);
		},
		redactMessage(message: AgentMessage, violations: readonly PolicyViolation[]) {
			const prose = extractAssistantProse(message);
			const redacted = applyFallbackRedaction(prose, violations, {
				modelSolution: options.modelSolution,
				forbiddenTokens: options.forbiddenTokens,
			});
			return replaceAssistantProse(message, redacted);
		},
		reportTelemetry(telemetry: SupervisorGateTelemetry) {
			options.onTelemetry?.(telemetry);
		},
	};
}
