/**
 * Pure server-anchored 15/20-minute Mission Clock & Synthesis state machine
 * (REQ-012, REQ-013, REQ-014, SPEC.md §4.4, ADR-004).
 *
 * Pure TypeScript only — zero I/O, zero implicit Date.now() (callers inject nowMs).
 */

import { titleFromPrompt } from "./contracts/graph.ts";
import type { LocalSttStatus } from "./local-stt.ts";

export const MISSION_DURATION_15_MIN_MS = 900_000 as const;
export const MISSION_DURATION_20_MIN_MS = 1_200_000 as const;
export const ALLOWED_MISSION_DURATIONS_MS = [
	MISSION_DURATION_15_MIN_MS,
	MISSION_DURATION_20_MIN_MS,
] as const;
export const WRAP_WARNING_THRESHOLD_MS = 180_000 as const;
export const SYNTHESIS_DURATION_MS = 180_000 as const;
export const MISSION_TARGET_MAX_CHARS = 200;

export type MissionDurationMs = typeof MISSION_DURATION_15_MIN_MS | typeof MISSION_DURATION_20_MIN_MS;

export type MissionPhase =
	| "active"
	| "wrap_warning"
	| "synthesis_locked"
	| "completed"
	| "deferred";

export type SynthesisInputMode = "text" | "stt" | "mixed";

export interface MissionSynthesis {
	startedAtMs: number;
	submittedAtMs?: number;
	inputMode: SynthesisInputMode;
	recallText: string;
	matchedConceptIds: string[];
	missedConceptIds: string[];
	promotedToMastery: boolean;
}

export interface MissionState {
	version: 1;
	chatId: string;
	targetText: string;
	durationMs: MissionDurationMs;
	startedAtMs: number;
	pausedAtMs: number | null;
	accumulatedPauseMs: number;
	phase: MissionPhase;
	synthesis?: MissionSynthesis;
}

export interface MissionClockView {
	phase: MissionPhase;
	elapsedMs: number;
	remainingMs: number;
	isPaused: boolean;
	isLocked: boolean;
	wrapWarning: boolean;
}

export function isAllowedMissionDuration(value: unknown): value is MissionDurationMs {
	return value === MISSION_DURATION_15_MIN_MS || value === MISSION_DURATION_20_MIN_MS;
}

export function resolveMissionTarget(
	targetText: unknown,
	fallbackPrompt?: string,
): { ok: true; targetText: string } | { ok: false; error: string } {
	const raw = typeof targetText === "string" ? targetText.replace(/\s+/g, " ").trim() : "";
	if (raw.length > 0) {
		if (raw.length > MISSION_TARGET_MAX_CHARS) {
			return {
				ok: false,
				error: `Mission target must be at most ${MISSION_TARGET_MAX_CHARS} characters.`,
			};
		}
		return { ok: true, targetText: raw };
	}
	if (typeof fallbackPrompt === "string" && fallbackPrompt.trim().length > 0) {
		const seeded = titleFromPrompt(fallbackPrompt);
		if (seeded.length > 0) {
			return { ok: true, targetText: seeded };
		}
	}
	return { ok: false, error: "Mission target cannot be blank." };
}

export interface CreateMissionInput {
	chatId: string;
	targetText?: unknown;
	fallbackPrompt?: string;
	durationMs?: unknown;
	nowMs: number;
}

export function createMissionState(
	input: CreateMissionInput,
): { ok: true; state: MissionState; view: MissionClockView } | { ok: false; status: 400; error: string } {
	if (!Number.isFinite(input.nowMs)) {
		return { ok: false, status: 400, error: "nowMs must be a finite epoch-millisecond timestamp." };
	}
	const duration =
		input.durationMs === undefined ? MISSION_DURATION_15_MIN_MS : input.durationMs;
	if (!isAllowedMissionDuration(duration)) {
		return {
			ok: false,
			status: 400,
			error: `Invalid mission duration (${String(duration)} ms); only 900000 (15 min) or 1200000 (20 min) are allowed.`,
		};
	}
	const resolved = resolveMissionTarget(input.targetText, input.fallbackPrompt);
	if (!resolved.ok) {
		return { ok: false, status: 400, error: resolved.error };
	}
	const state: MissionState = {
		version: 1,
		chatId: input.chatId,
		targetText: resolved.targetText,
		durationMs: duration,
		startedAtMs: input.nowMs,
		pausedAtMs: null,
		accumulatedPauseMs: 0,
		phase: "active",
	};
	return { ok: true, state, view: computeMissionClock(state, input.nowMs) };
}

/**
 * Compute drift-free mission remaining time and derived phase from server-anchored
 * timestamps. Remaining ms is strictly clamped at >= 0, and hitting 0 transitions
 * non-terminal missions into `synthesis_locked`.
 */
export function computeMissionClock(state: MissionState, nowMs: number): MissionClockView {
	const isPaused = state.pausedAtMs !== null;
	const effectiveNow = isPaused ? state.pausedAtMs! : nowMs;
	const rawElapsed = Math.max(0, effectiveNow - state.startedAtMs - state.accumulatedPauseMs);
	const clampedElapsed = Math.min(state.durationMs, rawElapsed);
	const rawRemaining = state.durationMs - rawElapsed;

	if (state.phase === "completed" || state.phase === "deferred") {
		return {
			phase: state.phase,
			elapsedMs: clampedElapsed,
			remainingMs: Math.max(0, rawRemaining),
			isPaused: false,
			isLocked: false,
			wrapWarning: false,
		};
	}

	if (state.phase === "synthesis_locked" || rawRemaining <= 0) {
		return {
			phase: "synthesis_locked",
			elapsedMs: state.durationMs,
			remainingMs: 0,
			isPaused: false,
			isLocked: true,
			wrapWarning: false,
		};
	}

	const remainingMs = Math.max(0, rawRemaining);
	const wrapWarning = remainingMs <= WRAP_WARNING_THRESHOLD_MS;
	return {
		phase: wrapWarning ? "wrap_warning" : "active",
		elapsedMs: clampedElapsed,
		remainingMs,
		isPaused,
		isLocked: false,
		wrapWarning,
	};
}

/** Synchronize persisted mission state phase to `nowMs`. */
export function syncMissionPhase(
	state: MissionState,
	nowMs: number,
): { state: MissionState; view: MissionClockView; changed: boolean } {
	const view = computeMissionClock(state, nowMs);
	if (view.phase === state.phase && (view.phase !== "synthesis_locked" || state.synthesis !== undefined)) {
		return { state, view, changed: false };
	}
	const next: MissionState = {
		...state,
		phase: view.phase,
		...(view.phase === "synthesis_locked"
			? {
					pausedAtMs: null,
					synthesis: state.synthesis ?? {
						startedAtMs: nowMs,
						inputMode: "text",
						recallText: "",
						matchedConceptIds: [],
						missedConceptIds: [],
						promotedToMastery: false,
					},
				}
			: {}),
	};
	return { state: next, view, changed: true };
}

export function pauseMission(state: MissionState, nowMs: number): MissionState {
	const { state: synced } = syncMissionPhase(state, nowMs);
	if (
		synced.phase === "synthesis_locked" ||
		synced.phase === "completed" ||
		synced.phase === "deferred" ||
		synced.pausedAtMs !== null
	) {
		return synced;
	}
	return {
		...synced,
		pausedAtMs: nowMs,
	};
}

export function resumeMission(state: MissionState, nowMs: number): MissionState {
	if (
		state.pausedAtMs === null ||
		state.phase === "synthesis_locked" ||
		state.phase === "completed" ||
		state.phase === "deferred"
	) {
		return syncMissionPhase(state, nowMs).state;
	}
	const pauseDelta = Math.max(0, nowMs - state.pausedAtMs);
	const resumed: MissionState = {
		...state,
		pausedAtMs: null,
		accumulatedPauseMs: state.accumulatedPauseMs + pauseDelta,
	};
	return syncMissionPhase(resumed, nowMs).state;
}

export function triggerWrapAndRecall(state: MissionState, nowMs: number): MissionState {
	if (state.phase === "completed" || state.phase === "deferred") {
		return state;
	}
	return {
		...state,
		pausedAtMs: null,
		phase: "synthesis_locked",
		synthesis: state.synthesis ?? {
			startedAtMs: nowMs,
			inputMode: "text",
			recallText: "",
			matchedConceptIds: [],
			missedConceptIds: [],
			promotedToMastery: false,
		},
	};
}

/**
 * Extend an active or wrap_warning 15-minute mission to the 20-minute ceiling
 * (`MISSION_DURATION_20_MIN_MS`) upon explicit learner autonomy confirmation (REQ-019).
 * Never extends past 20 min and never bypasses `synthesis_locked` / terminal states.
 */
export function extendMissionDuration(
	state: MissionState,
	nowMs: number,
): { ok: true; state: MissionState; view: MissionClockView } | { ok: false; status: 409; error: string } {
	const synced = syncMissionPhase(state, nowMs);
	if (
		synced.state.phase === "synthesis_locked" ||
		synced.state.phase === "completed" ||
		synced.state.phase === "deferred"
	) {
		return {
			ok: false,
			status: 409,
			error: `Cannot extend mission while in "${synced.state.phase}" phase.`,
		};
	}
	const extended: MissionState = {
		...synced.state,
		durationMs: MISSION_DURATION_20_MIN_MS,
	};
	const resynced = syncMissionPhase(extended, nowMs);
	return { ok: true, state: resynced.state, view: resynced.view };
}

export function formatMissionRemaining(remainingMs: number): string {
	const clampedSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
	const minutes = Math.floor(clampedSeconds / 60);
	const seconds = clampedSeconds % 60;
	return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

// ─── T8: Screen-Off 3-Minute Synthesis Gate & Deterministic KG Diff ──────────

export interface SynthesisProposition {
	id: string;
	name: string;
	statement: string;
	aliases?: readonly string[];
}

export interface SynthesisDiffResult {
	mode: "deterministic_kg_diff" | "freeform_fallback";
	deterministic: true;
	matched: SynthesisProposition[];
	missed: SynthesisProposition[];
	matchedConceptIds: string[];
	missedConceptIds: string[];
	planNodeLabels: string[];
	fallbackNotice?: string;
}

export interface SynthesisSttAvailability {
	canDictate: boolean;
	fallbackToText: boolean;
	notice?: string;
}

const STOPWORDS = new Set([
	"the", "and", "for", "that", "this", "with", "from", "into", "are", "was",
	"were", "has", "have", "had", "not", "but", "can", "will", "does", "did",
	"when", "where", "which", "who", "what", "why", "how", "its", "their",
	"them", "they", "then", "than", "only", "also", "more", "most", "some",
	"each", "other", "such", "been", "being", "about", "after", "before",
	"over", "under", "between", "through", "because", "while", "must", "should",
	"would", "could", "always", "never", "using", "used", "uses",
]);

function normalizeTokens(text: string): Set<string> {
	const tokens = text
		.toLowerCase()
		.replace(/[^a-z0-9_+#]+/g, " ")
		.split(/\s+/)
		.map((t) => t.trim())
		.filter((t) => t.length >= 3 && !STOPWORDS.has(t));
	return new Set(tokens);
}

/**
 * Transcript veil enforcement (REQ-013): returns true while mission phase is
 * `synthesis_locked` so the transcript stays obscured and new chat sends stay blocked
 * until the learner submits recall or explicitly defers.
 */
export function isTranscriptVeilActive(mission: MissionState | null, nowMs: number): boolean {
	if (!mission) return false;
	return computeMissionClock(mission, nowMs).phase === "synthesis_locked";
}

export function isChatSendBlockedByMission(mission: MissionState | null, nowMs: number): boolean {
	return isTranscriptVeilActive(mission, nowMs);
}

export function computeSynthesisRemainingMs(mission: MissionState, nowMs: number): number {
	const startedAt = mission.synthesis?.startedAtMs ?? nowMs;
	const elapsed = Math.max(0, nowMs - startedAt);
	return Math.max(0, SYNTHESIS_DURATION_MS - elapsed);
}

/**
 * Evaluate local Parakeet STT availability (`GET /api/stt/local`) and empty
 * transcription fallback. Never blocks text synthesis submission (REQ-013).
 */
export function resolveSynthesisSttAvailability(
	status: LocalSttStatus | null | undefined,
	lastTranscript?: string | null,
): SynthesisSttAvailability {
	if (!status || status.model.state !== "ready") {
		const reason =
			status?.model.state === "downloading"
				? "Local speech model is still downloading — continue in text mode."
				: "Local speech model is unavailable — text synthesis mode is active.";
		return {
			canDictate: false,
			fallbackToText: true,
			notice: reason,
		};
	}
	if (typeof lastTranscript === "string" && lastTranscript.trim().length === 0) {
		return {
			canDictate: true,
			fallbackToText: true,
			notice: "No speech was captured — you can type your recall directly and submit.",
		};
	}
	return {
		canDictate: true,
		fallbackToText: false,
	};
}

/**
 * Deterministic keyword/proposition coverage diff against session KG propositions (REQ-014).
 * Cold sessions with 0 KG propositions fall back cleanly to session plan nodes / freeform recap.
 */
export function diffSynthesisAgainstPropositions(
	recallText: string,
	propositions: readonly SynthesisProposition[],
	planNodeLabels: readonly string[] = [],
): SynthesisDiffResult {
	const cleanLabels = planNodeLabels.map((l) => l.trim()).filter(Boolean);
	if (propositions.length === 0) {
		return {
			mode: "freeform_fallback",
			deterministic: true,
			matched: [],
			missed: [],
			matchedConceptIds: [],
			missedConceptIds: [],
			planNodeLabels: cleanLabels,
			fallbackNotice:
				cleanLabels.length > 0
					? "No extracted KG propositions yet for this session — compare your recall against the session plan topics below."
					: "No extracted KG propositions yet for this session — freeform recall saved.",
		};
	}

	const lowerRecall = recallText.toLowerCase();
	const recallTokens = normalizeTokens(recallText);
	const matched: SynthesisProposition[] = [];
	const missed: SynthesisProposition[] = [];

	for (const prop of propositions) {
		const nameNorm = prop.name.trim().toLowerCase();
		const aliasMatch = (prop.aliases ?? []).some((alias) => {
			const clean = alias.trim().toLowerCase();
			return clean.length >= 3 && lowerRecall.includes(clean);
		});
		const directNameMatch = nameNorm.length >= 3 && lowerRecall.includes(nameNorm);

		const propTokens = normalizeTokens(
			[prop.name, prop.statement, ...(prop.aliases ?? [])].join(" "),
		);
		let overlap = 0;
		for (const token of propTokens) {
			if (recallTokens.has(token)) overlap += 1;
		}
		// Require >=40% of proposition tokens (minimum 2 when >3 tokens) so unrelated
		// propositions sharing 2 generic words (e.g. "raw", "type") are never false positives.
		const requiredOverlap =
			propTokens.size === 0 ? Infinity : propTokens.size <= 3 ? propTokens.size : Math.max(2, Math.ceil(propTokens.size * 0.4));

		if (directNameMatch || aliasMatch || overlap >= requiredOverlap) {
			matched.push(prop);
		} else {
			missed.push(prop);
		}
	}

	return {
		mode: "deterministic_kg_diff",
		deterministic: true,
		matched,
		missed,
		matchedConceptIds: matched.map((p) => p.id),
		missedConceptIds: missed.map((p) => p.id),
		planNodeLabels: cleanLabels,
	};
}

export function submitMissionSynthesis(
	state: MissionState,
	input: {
		recallText: string;
		inputMode: SynthesisInputMode;
		propositions: readonly SynthesisProposition[];
		planNodeLabels?: readonly string[];
		nowMs: number;
	},
): { ok: true; state: MissionState; diff: SynthesisDiffResult } | { ok: false; status: 400; error: string } {
	if (!isTranscriptVeilActive(state, input.nowMs)) {
		return {
			ok: false,
			status: 400,
			error: "Synthesis submission requires the mission to be in synthesis_locked phase.",
		};
	}
	const recallText = input.recallText.trim();
	if (recallText.length === 0) {
		return {
			ok: false,
			status: 400,
			error: "Recall text cannot be empty; type your summary or choose Defer.",
		};
	}
	const diff = diffSynthesisAgainstPropositions(recallText, input.propositions, input.planNodeLabels);
	const next: MissionState = {
		...state,
		pausedAtMs: null,
		phase: "completed",
		synthesis: {
			startedAtMs: state.synthesis?.startedAtMs ?? input.nowMs,
			submittedAtMs: input.nowMs,
			inputMode: input.inputMode,
			recallText,
			matchedConceptIds: diff.matchedConceptIds,
			missedConceptIds: diff.missedConceptIds,
			promotedToMastery: false,
		},
	};
	return { ok: true, state: next, diff };
}

export function deferMissionSynthesis(state: MissionState, nowMs: number): MissionState {
	return {
		...state,
		pausedAtMs: null,
		phase: "deferred",
		synthesis: state.synthesis ?? {
			startedAtMs: nowMs,
			inputMode: "text",
			recallText: "",
			matchedConceptIds: [],
			missedConceptIds: [],
			promotedToMastery: false,
		},
	};
}

export function markSynthesisPromoted(state: MissionState): MissionState {
	if (!state.synthesis) return state;
	return {
		...state,
		synthesis: {
			...state.synthesis,
			promotedToMastery: true,
		},
	};
}
