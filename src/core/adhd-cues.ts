/**
 * Pure ADHD Attention-Ergonomics Cue Tokens, Earned-Proof Checkpoints,
 * First-Use Jargon Gloss Registry, Deceptive Opener Cap, Micro-Novelty Cadence,
 * and Controllable Autonomy Guard (REQ-017, REQ-018, REQ-019, EX-01, EX-02).
 *
 * Pure TypeScript only — zero I/O, zero implicit Date.now().
 */

export const MAX_OPENING_PROBE_ITEMS = 3;
export const MAX_DECEPTIVE_OPENER_LINES = 10;
export const MICRO_NOVELTY_INTERVAL_DAYS = 21; // 3-week cadence
const MS_PER_DAY = 86_400_000;

export interface JargonEntry {
	term: string;
	gloss: string;
}

/** Curated Java / JVM / DSA domain jargon translated to plain code on first appearance. */
export const JAVA_JVM_DSA_JARGON_REGISTRY: readonly JargonEntry[] = [
	{
		term: "reified",
		gloss: "type information still present at runtime (unlike erased Java generics)",
	},
	{
		term: "method descriptor",
		gloss: "JVM signature encoding parameter and return types, e.g. (II)V",
	},
	{
		term: "type erasure",
		gloss: "javac removing generic type parameters and substituting raw types/bounds in bytecode",
	},
	{
		term: "bridge method",
		gloss: "synthetic method emitted by javac to keep overriding working after type erasure",
	},
	{
		term: "heap pollution",
		gloss: "a parameterized variable pointing to an object of an incompatible runtime type",
	},
	{
		term: "invariant",
		gloss: "a property that must remain true before and after every step or operation",
	},
	{
		term: "happens-before",
		gloss: "JVM memory-ordering guarantee that one thread's write is visible to another thread's read",
	},
	{
		term: "amortized",
		gloss: "average cost per operation spread across a full sequence, including rare expensive resizes",
	},
	{
		term: "escape analysis",
		gloss: "JIT check deciding whether an allocated object stays local to a method/thread",
	},
	{
		term: "safepoint",
		gloss: "execution point where JVM threads can pause cleanly for GC or deoptimization",
	},
	{
		term: "monomorphic",
		gloss: "call site that observes only one concrete receiver class at runtime",
	},
	{
		term: "covariance",
		gloss: "allowing a subtype container where a supertype container is expected (e.g. ? extends T)",
	},
	{
		term: "contravariance",
		gloss: "allowing a supertype consumer where a subtype consumer is expected (e.g. ? super T)",
	},
];

export interface JargonGlossResult {
	annotatedText: string;
	newlyGlossed: JargonEntry[];
	seenTerms: string[];
}

function escapeRegExp(literal: string): string {
	return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Attach plain-language glosses on FIRST appearance of registered Java/JVM/DSA terms
 * within a session. Subsequent appearances in the same session are left clean (idempotent).
 */
export function attachFirstUseJargonGlosses(
	text: string,
	alreadySeenTerms: Iterable<string> = [],
	registry: readonly JargonEntry[] = JAVA_JVM_DSA_JARGON_REGISTRY,
): JargonGlossResult {
	const seen = new Set<string>(Array.from(alreadySeenTerms, (t) => t.toLowerCase()));
	const newlyGlossed: JargonEntry[] = [];
	let annotatedText = text;

	for (const entry of registry) {
		const key = entry.term.toLowerCase();
		if (seen.has(key)) continue;
		const re = new RegExp(`\\b(${escapeRegExp(entry.term)})\\b`, "i");
		const match = re.exec(annotatedText);
		if (!match) continue;
		seen.add(key);
		newlyGlossed.push(entry);
		const matchedToken = match[1]!;
		const start = match.index;
		const end = start + matchedToken.length;
		annotatedText =
			annotatedText.slice(0, start) +
			`${matchedToken} (${entry.gloss})` +
			annotatedText.slice(end);
	}

	return {
		annotatedText,
		newlyGlossed,
		seenTerms: Array.from(seen),
	};
}

// ─── Cue-Token & Split-Layout Parser ─────────────────────────────────────────

export interface ParsedAdhdMessage {
	hasTrapCheck: boolean;
	brokenTokens: string[];
	verdictLine: string | null;
	actionBlock: string;
	splitLayoutActive: boolean;
	blocks: Array<{
		kind: "trap_check" | "verdict" | "pinpoint" | "action" | "plain";
		text: string;
	}>;
}

const TRAP_CHECK_RE = /\[TRAP CHECK\]/i;
const PINPOINT_RE = /(?:\[PINPOINT:\s*`([^`]+)`\]|(?:broken token|pinpoint)\s*:\s*`([^`]+)`)/gi;

/**
 * Parse learner-facing ADHD cue tokens (`[TRAP CHECK]`, broken-token pinpoint,
 * 1-line anti-spiral verdict separated by blank line from single action).
 * Respects user toggle `splitLayout: false` (`EV-09` user-control requirement).
 */
export function parseAdhdCueMessage(
	rawText: string,
	options: { splitLayout?: boolean } = {},
): ParsedAdhdMessage {
	const splitLayoutActive = options.splitLayout !== false;
	const trimmed = rawText.trim();
	const hasTrapCheck = TRAP_CHECK_RE.test(trimmed);

	const brokenTokens: string[] = [];
	let pinMatch: RegExpExecArray | null;
	PINPOINT_RE.lastIndex = 0;
	while ((pinMatch = PINPOINT_RE.exec(trimmed)) !== null) {
		const tok = (pinMatch[1] ?? pinMatch[2] ?? "").trim();
		if (tok && !brokenTokens.includes(tok)) brokenTokens.push(tok);
	}

	// Strip leading [TRAP CHECK] prefix for structural verdict/action splitting
	const withoutTrapPrefix = trimmed.replace(/^\s*\[TRAP CHECK\]\s*:?\s*/i, "").trim();
	const paragraphs = withoutTrapPrefix
		.split(/\n\s*\n/)
		.map((p) => p.trim())
		.filter(Boolean);

	let verdictLine: string | null = null;
	let actionBlock = withoutTrapPrefix;

	if (paragraphs.length >= 2 && !paragraphs[0]!.includes("\n")) {
		verdictLine = paragraphs[0]!;
		actionBlock = paragraphs.slice(1).join("\n\n");
	}

	if (!splitLayoutActive) {
		return {
			hasTrapCheck,
			brokenTokens,
			verdictLine,
			actionBlock,
			splitLayoutActive: false,
			blocks: [{ kind: "plain", text: trimmed }],
		};
	}

	const blocks: ParsedAdhdMessage["blocks"] = [];
	if (hasTrapCheck) {
		blocks.push({ kind: "trap_check", text: "TRAP CHECK" });
	}
	if (verdictLine) {
		blocks.push({ kind: "verdict", text: verdictLine });
	}
	for (const token of brokenTokens) {
		blocks.push({ kind: "pinpoint", text: token });
	}
	if (actionBlock.length > 0) {
		blocks.push({ kind: "action", text: actionBlock });
	}

	return {
		hasTrapCheck,
		brokenTokens,
		verdictLine,
		actionBlock,
		splitLayoutActive: true,
		blocks,
	};
}

// ─── 2-Part Earned-Proof Checkpoint Contract (EX-02, REQ-018) ────────────────

export interface EarnedProofCheckpoint {
	provenCapability: string;
	realCodePayoff: string;
}

export interface EarnedProofValidation {
	ok: boolean;
	noFakePraise: boolean;
	violations: string[];
}

const HOLLOW_PRAISE_PATTERNS: readonly RegExp[] = [
	/\bawesome\s+(?:job|work|effort|try)\b/i,
	/\bgreat\s+(?:job|work|effort|try)\b/i,
	/\bgood\s+(?:job|work|try)\b/i,
	/\byou(?:'re|\s+are)\s+(?:so\s+)?(?:smart|brilliant|amazing|awesome|a\s+genius)\b/i,
	/\bfantastic\s+(?:job|work)\b/i,
	/\bamazing\s+(?:job|work)\b/i,
	/\bsuperstar\b/i,
	/\bcrushed\s+it\b/i,
	/\bnailed\s+it\b/i,
];

export function containsHollowPraise(text: string): boolean {
	return HOLLOW_PRAISE_PATTERNS.some((re) => re.test(text));
}

export function validateEarnedProofCheckpoint(
	checkpoint: Partial<EarnedProofCheckpoint> | null | undefined,
): EarnedProofValidation {
	const violations: string[] = [];
	const capability = typeof checkpoint?.provenCapability === "string" ? checkpoint.provenCapability.trim() : "";
	const payoff = typeof checkpoint?.realCodePayoff === "string" ? checkpoint.realCodePayoff.trim() : "";

	if (capability.length === 0) {
		violations.push("Missing concrete provenCapability statement.");
	}
	if (payoff.length === 0) {
		violations.push("Missing concrete realCodePayoff statement.");
	}

	const hasPraise = containsHollowPraise(capability) || containsHollowPraise(payoff);
	if (hasPraise) {
		violations.push("Earned-proof checkpoint rejected: hollow praise/flattery violates noFakePraise.");
	}

	return {
		ok: violations.length === 0,
		noFakePraise: !hasPraise,
		violations,
	};
}

/**
 * Extract an inline 2-part Earned-Proof Checkpoint block from assistant prose:
 *   [EARNED PROOF]
 *   Proven: ...
 *   Real-code payoff: ...
 * Only emits `checkpoint` when it passes `validateEarnedProofCheckpoint` (`noFakePraise`).
 */
export function extractEarnedProofCheckpoint(text: string): {
	body: string;
	checkpoint: EarnedProofCheckpoint | null;
} {
	const blockRe =
		/\[EARNED PROOF\]\s*\n\s*(?:\*\*)?Proven(?:\s+capability)?(?:\*\*)?:\s*([^\n]+)\n\s*(?:\*\*)?Real-code\s+payoff(?:\*\*)?:\s*([^\n]+)/i;
	const match = blockRe.exec(text);
	if (!match) return { body: text, checkpoint: null };
	const candidate: EarnedProofCheckpoint = {
		provenCapability: match[1]!.trim(),
		realCodePayoff: match[2]!.trim(),
	};
	const validation = validateEarnedProofCheckpoint(candidate);
	const body = (text.slice(0, match.index) + text.slice(match.index + match[0].length)).trim();
	return {
		body,
		checkpoint: validation.ok ? candidate : null,
	};
}

// ─── Deceptive Opener & Opening Probe Cap (REQ-017) ──────────────────────────

export interface OpenerValidationResult {
	ok: boolean;
	lineCount: number;
	maxLines: number;
	reason?: string;
}

export function validateDeceptiveOpener(snippet: string): OpenerValidationResult {
	const normalized = snippet.replace(/\r\n/g, "\n").trim();
	// Strip outer markdown fence if provided
	const fenceMatch = /^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/.exec(normalized);
	const body = fenceMatch ? fenceMatch[1]! : normalized;
	const lines = body.length === 0 ? [] : body.split("\n");
	const lineCount = lines.length;
	if (lineCount === 0) {
		return {
			ok: false,
			lineCount: 0,
			maxLines: MAX_DECEPTIVE_OPENER_LINES,
			reason: "Deceptive opener snippet cannot be empty.",
		};
	}
	if (lineCount > MAX_DECEPTIVE_OPENER_LINES) {
		return {
			ok: false,
			lineCount,
			maxLines: MAX_DECEPTIVE_OPENER_LINES,
			reason: `Deceptive opener snippet has ${lineCount} lines (max ${MAX_DECEPTIVE_OPENER_LINES}).`,
		};
	}
	return { ok: true, lineCount, maxLines: MAX_DECEPTIVE_OPENER_LINES };
}

export function validateOpeningProbeItemCount(itemCount: number): boolean {
	return Number.isInteger(itemCount) && itemCount >= 0 && itemCount <= MAX_OPENING_PROBE_ITEMS;
}

// ─── 3-Week Micro-Novelty Cadence Calculator (REQ-019) ───────────────────────

export type NoveltyModality =
	| "voice_recall"
	| "bytecode_javap_demo"
	| "adversarial_bug_hunt"
	| "whiteboard_trace";

const NOVELTY_ROTATION: readonly NoveltyModality[] = [
	"voice_recall",
	"bytecode_javap_demo",
	"adversarial_bug_hunt",
	"whiteboard_trace",
];

const NOVELTY_COPY: Record<NoveltyModality, string> = {
	voice_recall: "Switch modality: try a 3-minute voice-first recall check this week.",
	bytecode_javap_demo: "Switch modality: inspect one tricky Java snippet with javap -c -p.",
	adversarial_bug_hunt: "Switch modality: open with a 1-token deceptive bug hunt before theory.",
	whiteboard_trace: "Switch modality: trace heap/stack pointer mutations step by step.",
};

export interface MicroNoveltySuggestion {
	due: boolean;
	daysSinceRotation: number;
	suggestedModality?: NoveltyModality;
	message?: string;
}

export function computeMicroNoveltySuggestion(input: {
	lastRotationMs: number;
	nowMs: number;
	currentModality?: NoveltyModality;
}): MicroNoveltySuggestion {
	const elapsedMs = Math.max(0, input.nowMs - input.lastRotationMs);
	const daysSinceRotation = Math.floor(elapsedMs / MS_PER_DAY);
	if (daysSinceRotation < MICRO_NOVELTY_INTERVAL_DAYS) {
		return { due: false, daysSinceRotation };
	}
	const currentIdx = input.currentModality
		? NOVELTY_ROTATION.indexOf(input.currentModality)
		: -1;
	const nextModality = NOVELTY_ROTATION[(currentIdx + 1) % NOVELTY_ROTATION.length]!;
	return {
		due: true,
		daysSinceRotation,
		suggestedModality: nextModality,
		message: NOVELTY_COPY[nextModality],
	};
}

// ─── Controllable Autonomy Confirmation Guard (REQ-019) ──────────────────────

export type AutonomyMutationKind = "lesson_map_edit" | "timer_extend" | "phase_skip";

export interface AutonomyProposal {
	id: string;
	kind: AutonomyMutationKind;
	summary: string;
	payload: Record<string, unknown>;
	status: "pending" | "confirmed" | "rejected";
	applied: boolean;
	createdAtMs: number;
	resolvedAtMs?: number;
}

/**
 * Create a pending proposal for a lesson-map or timer mutation.
 * Unconfirmed requests ALWAYS stay `status: "pending", applied: false` —
 * never mutating silently without explicit learner confirmation.
 */
export function createAutonomyProposal(input: {
	id: string;
	kind: AutonomyMutationKind;
	summary: string;
	payload?: Record<string, unknown>;
	nowMs: number;
}): AutonomyProposal {
	return {
		id: input.id,
		kind: input.kind,
		summary: input.summary.trim(),
		payload: input.payload ? { ...input.payload } : {},
		status: "pending",
		applied: false,
		createdAtMs: input.nowMs,
	};
}

export function resolveAutonomyProposal(
	proposal: AutonomyProposal,
	decision: "confirm" | "reject" | null | undefined,
	nowMs: number,
): AutonomyProposal {
	if (proposal.status !== "pending") return proposal;
	if (decision === "confirm") {
		return {
			...proposal,
			status: "confirmed",
			applied: true,
			resolvedAtMs: nowMs,
		};
	}
	if (decision === "reject") {
		return {
			...proposal,
			status: "rejected",
			applied: false,
			resolvedAtMs: nowMs,
		};
	}
	return {
		...proposal,
		status: "pending",
		applied: false,
	};
}
