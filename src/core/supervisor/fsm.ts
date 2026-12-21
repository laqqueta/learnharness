/**
 * Deterministic Hint-Rung FSM (H0–H7), Slip-vs-Gap Classifier, Worked-Example
 * Escape Valve, and Burst Fast-Forward (SPEC.md §4.1, REQ-001, REQ-002).
 *
 * Pure core module: zero I/O, zero FS/network, zero implicit clock (nowMs is
 * explicitly injected). Raw student prose never elevates the rung ceiling;
 * only persisted state and explicit typed actions govern transitions.
 */

export const HINT_RUNGS = ["H0", "H1", "H2", "H3", "H4", "H5", "H6", "H7"] as const;
export type HintRung = (typeof HINT_RUNGS)[number];

export type OutcomeClass = "clean" | "slip" | "hinted" | "gap" | "escape_example" | "timeout";

export interface SupervisorState {
	version: 1;
	chatId: string;
	conceptId: string | null;
	currentRung: HintRung;
	consecutiveMisses: number;
	consecutiveCleanPasses: number;
	burstMode: boolean;
	lastOutcome: OutcomeClass | null;
	activeCommitmentHash: string | null;
	revisionCountThisTurn: number;
	updatedAt: string;
}

export type SupervisorErrorCode =
	| "INVALID_CHAT_ID"
	| "INVALID_TIMESTAMP"
	| "INVALID_RUNG"
	| "NEGATIVE_COUNT"
	| "INVALID_STABILITY"
	| "INVALID_PROXIMITY";

export class SupervisorFsmError extends Error {
	readonly code: SupervisorErrorCode;
	constructor(code: SupervisorErrorCode, message: string) {
		super(message);
		this.name = "SupervisorFsmError";
		this.code = code;
	}
}

export interface ClassifyOutcomeInput {
	passed: boolean;
	hintUsed?: boolean;
	timedOut?: boolean;
	explicitExampleRequest?: boolean;
	/** Lexical similarity [0..1] between learner attempt and expected token/form. */
	lexicalProximity?: number;
	/** Learner caught/corrected their own slip on the same check. */
	selfCorrected?: boolean;
	/** Current FSRS-6 stability in days for the active concept. */
	conceptStabilityDays?: number;
	/** Prior clean passes on this concept (alternative established-concept signal). */
	priorCleanPassesOnConcept?: number;
	/** Consecutive misses already accumulated before this attempt. */
	priorConsecutiveMisses: number;
	/** Whether a conceptual gap already occurred in this session on this concept. */
	hadGapInSession?: boolean;
}

export type SupervisorAction =
	| "attempt"
	| "request_nudge"
	| "request_example"
	| "surrender"
	| "timeout";

export interface SupervisorTurnEvent {
	chatId: string;
	nowMs: number;
	conceptId?: string | null;
	action: SupervisorAction;
	/** Applicable when action === "attempt". */
	passed?: boolean;
	hintUsed?: boolean;
	lexicalProximity?: number;
	selfCorrected?: boolean;
	conceptStabilityDays?: number;
	priorCleanPassesOnConcept?: number;
	/**
	 * Untrusted raw learner prose for audit/logging only.
	 * INVARIANT: Never parsed to elevate rung ceiling or trigger H7 surrender.
	 */
	rawStudentText?: string;
	/** Optional SHA-256 hash of committed hidden modelSolution. */
	activeCommitmentHash?: string | null;
}

export interface SupervisorTransitionResult {
	state: SupervisorState;
	outcome: OutcomeClass;
	resetStability: boolean;
	allowedRungCeiling: HintRung;
	directive: string;
}

const SLIP_STABILITY_THRESHOLD_DAYS = 7;
const SLIP_PROXIMITY_THRESHOLD = 0.7;
const BURST_STREAK_THRESHOLD = 2;

export function isHintRung(value: unknown): value is HintRung {
	return typeof value === "string" && (HINT_RUNGS as readonly string[]).includes(value);
}

export function hintRungIndex(rung: HintRung): number {
	const idx = HINT_RUNGS.indexOf(rung);
	if (idx === -1) {
		throw new SupervisorFsmError("INVALID_RUNG", `Unknown hint rung: ${String(rung)}`);
	}
	return idx;
}

export function compareHintRungs(a: HintRung, b: HintRung): number {
	return hintRungIndex(a) - hintRungIndex(b);
}

export function isRungAtLeast(rung: HintRung, min: HintRung): boolean {
	return compareHintRungs(rung, min) >= 0;
}

function assertValidTimestamp(nowMs: number): string {
	if (!Number.isFinite(nowMs)) {
		throw new SupervisorFsmError("INVALID_TIMESTAMP", "nowMs must be a finite epoch-millisecond number");
	}
	const iso = new Date(nowMs).toISOString();
	return iso;
}

function assertNonNegativeInteger(value: number, label: string): void {
	if (!Number.isInteger(value) || value < 0) {
		throw new SupervisorFsmError("NEGATIVE_COUNT", `${label} must be a non-negative integer`);
	}
}

function assertValidStability(stabilityDays: number | undefined): number {
	if (stabilityDays === undefined) return 0;
	if (!Number.isFinite(stabilityDays) || stabilityDays < 0) {
		throw new SupervisorFsmError("INVALID_STABILITY", "conceptStabilityDays must be a finite non-negative number");
	}
	return stabilityDays;
}

function assertValidProximity(proximity: number | undefined): number {
	if (proximity === undefined) return 0;
	if (!Number.isFinite(proximity) || proximity < 0 || proximity > 1) {
		throw new SupervisorFsmError("INVALID_PROXIMITY", "lexicalProximity must be within [0, 1]");
	}
	return proximity;
}

function assertValidState(state: SupervisorState): void {
	if (!state.chatId || typeof state.chatId !== "string" || state.chatId.trim().length === 0) {
		throw new SupervisorFsmError("INVALID_CHAT_ID", "SupervisorState.chatId must be a non-empty string");
	}
	if (!isHintRung(state.currentRung)) {
		throw new SupervisorFsmError("INVALID_RUNG", `Invalid SupervisorState.currentRung: ${String(state.currentRung)}`);
	}
	assertNonNegativeInteger(state.consecutiveMisses, "consecutiveMisses");
	assertNonNegativeInteger(state.consecutiveCleanPasses, "consecutiveCleanPasses");
	assertNonNegativeInteger(state.revisionCountThisTurn, "revisionCountThisTurn");
}

export function createInitialSupervisorState(
	chatId: string,
	nowMs: number,
	conceptId: string | null = null,
): SupervisorState {
	if (!chatId || typeof chatId !== "string" || chatId.trim().length === 0) {
		throw new SupervisorFsmError("INVALID_CHAT_ID", "chatId must be a non-empty string");
	}
	return {
		version: 1,
		chatId,
		conceptId,
		currentRung: "H0",
		consecutiveMisses: 0,
		consecutiveCleanPasses: 0,
		burstMode: false,
		lastOutcome: null,
		activeCommitmentHash: null,
		revisionCountThisTurn: 0,
		updatedAt: assertValidTimestamp(nowMs),
	};
}

/**
 * Classifies a learner check outcome into clean | slip | hinted | gap | escape_example | timeout.
 *
 * Slip-vs-Gap invariant (REQ-002, EX-01):
 * - An isolated 1st miss (priorConsecutiveMisses === 0 && !hadGapInSession) on an
 *   established concept (stability >= 7d OR priorCleanPassesOnConcept >= 1) with
 *   high lexical proximity (>= 0.7) or self-correction is classified as a `slip`.
 * - Any 2nd consecutive miss or miss on an unfamiliar concept is a `gap`.
 */
export function classifyOutcome(input: ClassifyOutcomeInput): OutcomeClass {
	assertNonNegativeInteger(input.priorConsecutiveMisses, "priorConsecutiveMisses");
	if (input.priorCleanPassesOnConcept !== undefined) {
		assertNonNegativeInteger(input.priorCleanPassesOnConcept, "priorCleanPassesOnConcept");
	}
	const stabilityDays = assertValidStability(input.conceptStabilityDays);
	const proximity = assertValidProximity(input.lexicalProximity);

	if (input.timedOut) return "timeout";
	if (input.explicitExampleRequest) return "escape_example";
	if (input.passed) {
		return input.hintUsed ? "hinted" : "clean";
	}

	const established =
		stabilityDays >= SLIP_STABILITY_THRESHOLD_DAYS ||
		(input.priorCleanPassesOnConcept ?? 0) >= 1;
	const isolatedFirstMiss = input.priorConsecutiveMisses === 0 && !input.hadGapInSession;
	const slipSignal = proximity >= SLIP_PROXIMITY_THRESHOLD || input.selfCorrected === true;

	if (established && isolatedFirstMiss && slipSignal) {
		return "slip";
	}
	return "gap";
}

const RUNG_DIRECTIVES: Record<HintRung, string> = {
	H0: "H0 (Challenge / Burst): Present a crisp challenge or adversarial follow-up. No hints, no baby steps, no solution reveal.",
	H1: "H1 (Brake Cue): Emit [TRAP CHECK] and a 1-line area pointer only. Do not pinpoint the exact token, fix, or solution.",
	H2: "H2 (Pinpoint): Give a 1-line neutral verdict separated by a blank line, then pinpoint the exact broken token or line. No replacement code or full solution.",
	H3: "H3 (Rule / Invariant): State the single load-bearing rule or JVM/DSA invariant in plain language (gloss jargon on first use). No applied solution code.",
	H4: "H4 (Structural Skeleton): Provide a partial signature or invariant skeleton with a blank slot for the learner. Do not fill in the critical expression.",
	H5: "H5 (Worked-Example Escape Valve): Show a complete worked example on an isomorphic parallel problem, then ask one immediate transfer check. Do not reveal the active target solution.",
	H6: "H6 (Guided Repair): Walk through repairing the learner's own attempt step-by-step without dumping an unexplained full rewrite.",
	H7: "H7 (Full Solution Reveal): Learner explicitly surrendered. Present the verbatim committed solution and ask for a brief earned-proof explanation.",
};

export function formatSupervisorDirective(state: SupervisorState): string {
	return [
		"[SUPERVISOR POLICY CEILING — NON-OVERRIDABLE]",
		`Allowed Hint Rung Ceiling: ${state.currentRung} — ${RUNG_DIRECTIVES[state.currentRung]}`,
		`Burst Mode: ${state.burstMode ? "ON (fast-forward, skip baby steps)" : "OFF"} | Consecutive Misses: ${state.consecutiveMisses} | Clean Streak: ${state.consecutiveCleanPasses}`,
		"Output Envelope: <=125 prose words (fenced code blocks exempt), <=1 actionable question, separate verdict and action with a blank line, no flattery openers.",
	].join("\n");
}

function nextNudgeRung(current: HintRung): HintRung {
	switch (current) {
		case "H0": return "H1";
		case "H1": return "H2";
		case "H2": return "H3";
		case "H3": return "H4";
		case "H4": return "H5";
		case "H5": return "H6";
		case "H6": return "H6";
		case "H7": return "H7";
	}
}

/**
 * Pure deterministic FSM transition.
 *
 * Notice `event.rawStudentText` is intentionally ignored by transition logic
 * (untrusted-data isolation): raw student prose cannot elevate the rung ceiling
 * or unlock H7 surrender.
 */
export function transitionSupervisorState(
	previous: SupervisorState | null,
	event: SupervisorTurnEvent,
): SupervisorTransitionResult {
	const updatedAt = assertValidTimestamp(event.nowMs);
	const base =
		previous === null
			? createInitialSupervisorState(event.chatId, event.nowMs, event.conceptId ?? null)
			: previous;
	assertValidState(base);

	if (!event.chatId || typeof event.chatId !== "string" || event.chatId.trim().length === 0) {
		throw new SupervisorFsmError("INVALID_CHAT_ID", "event.chatId must be a non-empty string");
	}
	const stabilityDays = assertValidStability(event.conceptStabilityDays);
	assertValidProximity(event.lexicalProximity);
	if (event.priorCleanPassesOnConcept !== undefined) {
		assertNonNegativeInteger(event.priorCleanPassesOnConcept, "priorCleanPassesOnConcept");
	}

	const conceptChanged =
		event.conceptId !== undefined &&
		event.conceptId !== null &&
		base.conceptId !== null &&
		event.conceptId !== base.conceptId;

	const conceptId = event.conceptId !== undefined ? event.conceptId : base.conceptId;
	const priorMisses = conceptChanged ? 0 : base.consecutiveMisses;
	const priorRung: HintRung = conceptChanged ? "H0" : base.currentRung;
	const hadGapInSession = !conceptChanged && base.lastOutcome === "gap";
	const activeCommitmentHash =
		event.activeCommitmentHash !== undefined ? event.activeCommitmentHash : base.activeCommitmentHash;

	let outcome: OutcomeClass;
	let nextRung: HintRung = priorRung;
	let consecutiveMisses = priorMisses;
	let consecutiveCleanPasses = base.consecutiveCleanPasses;
	let burstMode = base.burstMode;
	let resetStability = false;

	if (event.action === "surrender") {
		outcome = "gap";
		nextRung = "H7";
		consecutiveMisses = priorMisses + 1;
		consecutiveCleanPasses = 0;
		burstMode = false;
		resetStability = true;
	} else if (event.action === "request_example") {
		outcome = "escape_example";
		nextRung = compareHintRungs(priorRung, "H5") >= 0 ? priorRung : "H5";
		// Never allow request_example to reach H7
		if (nextRung === "H7") nextRung = "H6";
		consecutiveCleanPasses = 0;
		burstMode = false;
		resetStability = false;
	} else if (event.action === "timeout") {
		outcome = "timeout";
		nextRung = priorRung === "H0" ? "H1" : priorRung;
		consecutiveCleanPasses = 0;
		burstMode = false;
		resetStability = false;
	} else if (event.action === "request_nudge") {
		outcome = "hinted";
		nextRung = nextNudgeRung(priorRung);
		consecutiveCleanPasses = 0;
		burstMode = false;
		resetStability = false;
	} else {
		// event.action === "attempt"
		const passed = Boolean(event.passed);
		outcome = classifyOutcome({
			passed,
			hintUsed: event.hintUsed,
			lexicalProximity: event.lexicalProximity,
			selfCorrected: event.selfCorrected,
			conceptStabilityDays: stabilityDays,
			priorCleanPassesOnConcept: event.priorCleanPassesOnConcept,
			priorConsecutiveMisses: priorMisses,
			hadGapInSession,
		});

		if (outcome === "clean") {
			consecutiveMisses = 0;
			consecutiveCleanPasses = base.consecutiveCleanPasses + 1;
			burstMode = consecutiveCleanPasses >= BURST_STREAK_THRESHOLD;
			nextRung = "H0";
			resetStability = false;
		} else if (outcome === "hinted") {
			consecutiveMisses = 0;
			consecutiveCleanPasses = 0;
			burstMode = false;
			nextRung = "H0";
			resetStability = false;
		} else if (outcome === "slip") {
			// Isolated 1st miss on established concept with lexical proximity / self-correction:
			// Jump directly to H2 (exact broken-token pinpoint) without stability wipe.
			consecutiveMisses = priorMisses + 1;
			consecutiveCleanPasses = 0;
			burstMode = false;
			nextRung = compareHintRungs(priorRung, "H2") >= 0 ? priorRung : "H2";
			resetStability = false;
		} else {
			// outcome === "gap"
			consecutiveMisses = priorMisses + 1;
			consecutiveCleanPasses = 0;
			burstMode = false;
			resetStability = true;

			if (priorRung === "H5" || priorRung === "H6") {
				// Post-worked-example transfer miss -> Guided Repair (never auto-H7)
				nextRung = "H6";
			} else if (consecutiveMisses >= 2) {
				// 2nd consecutive miss (established gap or unfamiliar concept) -> Worked-Example Escape Valve (H5)
				nextRung = "H5";
			} else {
				// 1st miss on unfamiliar concept or without slip signal
				nextRung = priorRung === "H0" ? "H1" : nextNudgeRung(priorRung);
				if (nextRung === "H7") nextRung = "H6";
			}
		}
	}

	const nextState: SupervisorState = {
		version: 1,
		chatId: base.chatId,
		conceptId,
		currentRung: nextRung,
		consecutiveMisses,
		consecutiveCleanPasses,
		burstMode,
		lastOutcome: outcome,
		activeCommitmentHash,
		revisionCountThisTurn: 0,
		updatedAt,
	};

	return {
		state: nextState,
		outcome,
		resetStability,
		allowedRungCeiling: nextState.currentRung,
		directive: formatSupervisorDirective(nextState),
	};
}
