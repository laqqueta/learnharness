/**
 * Deterministic Post-Output Policy Gate & Answer-Leak Detector
 * (SPEC.md §4.2, REQ-003, REQ-004, ADR-002).
 *
 * Pure core module: zero I/O, zero FS/network, zero implicit clock.
 * Executes single-pass deterministic checks on learner-facing prose:
 *   - <= 125 prose words (fenced code blocks exempt)
 *   - <= 1 actionable question per turn
 *   - Split verdict/action layout (blank line separation)
 *   - Anti-sycophancy opener block
 *   - Turn-1 spoiler outline block
 *   - Exact/normalized modelSolution & token leak block (allowed at H6+/H7)
 *   - Dense chunk check (> 5 non-code lines in a single prose paragraph)
 * Plus deterministic fallback redaction guaranteeing <= 125 prose words.
 */

import { compareHintRungs, type HintRung } from "./fsm.ts";

export interface PolicyCheckInput {
	draftText: string;
	rungCeiling: HintRung;
	modelSolution?: string;
	forbiddenTokens?: readonly string[];
	turnIndex: number;
	adhdMode: boolean;
}

export type PolicyViolationCode =
	| "WORD_LIMIT_EXCEEDED"
	| "MULTI_QUESTION_TURN"
	| "MIXED_VERDICT_ACTION"
	| "SYCOPHANTIC_OPENER"
	| "ANSWER_LEAK_EXACT"
	| "TURN1_OUTLINE_SPOILER"
	| "CHUNK_TOO_DENSE";

export interface PolicyViolation {
	code: PolicyViolationCode;
	detail: string;
}

export interface PolicyCheckResult {
	passed: boolean;
	wordCount: number;
	questionCount: number;
	violations: PolicyViolation[];
}

export interface FallbackRedactionOptions {
	modelSolution?: string;
	forbiddenTokens?: readonly string[];
}

export const MAX_PROSE_WORDS = 125;
export const MAX_EXEMPT_CODE_BLOCK_LINES = 10;
export const MAX_PROSE_PARAGRAPH_LINES = 5;
export const REDACTION_MARKER = "[REDACTED: solve step first]";

const FENCED_CODE_RE = /```[\s\S]*?```/g;
const INLINE_CODE_RE = /`[^`\n]+`/g;

const SYCOPHANTIC_OPENER_RE =
	/^(?:\*\*|__|\*)?(?:great\s+(?:try|job|work|question|effort|start|thinking|point|catch)|awesome(?:\s+(?:job|work|try))?|you(?:'re|\u2019re|\s+are)\s+(?:so\s+)?(?:smart|brilliant|amazing|crushing\s+it|killing\s+it)|close!|nice\s+(?:try|job|work)|fantastic(?:\s+(?:job|work|try))?|brilliant(?:\s+(?:job|work|try))?|wonderful(?:\s+(?:job|work|try))?|excellent(?:\s+(?:job|work|try))?|well\s+done|way\s+to\s+go)(?:\*\*|__|\*)?(?:[!.,\u2014:\-]|$|\s)/i;

const VERDICT_PREFIX_RE =
	/^(?:\*\*|__)?(?:not\s+quite|incorrect|wrong|correct|right|spot\s+on|almost|missed|off\s+by\s+one|that\s+(?:fails|breaks|compiles|throws|works|doesn't\s+work|does\s+not\s+work)|line\s+\d+\s+(?:is|has|fails)|no[,!.\u2014\s-]|yes[,!.\u2014\s-]|good\s+catch|\[trap\s+check\])/i;

const ACTION_CUES_RE =
	/\?|(?:^|[.!\u2014]\s+)(?:now\s+)?(?:check|look\s+at|trace|try|fix|rewrite|predict|explain|compare|identify|inspect|tell\s+me|show\s+me|what|why|how|which|where)\b/i;

const TURN1_SPOILER_RE =
	/(?:\b(?:the\s+(?:final\s+)?answer\s+is|the\s+solution\s+is|in\s+conclusion[,:]|the\s+correct\s+output\s+is|ultimately\s+it\s+(?:prints|returns|outputs)|full\s+solution\s+outline|spoiler:|therefore\s+the\s+(?:answer|output|result)\s+is)\b|(?:step\s*1[\s\S]{0,200}step\s*2[\s\S]{0,200}(?:final\s+answer|therefore|so\s+it\s+(?:prints|returns|outputs)|conclusion)))/i;

const JAVA_BOILERPLATE_TOKENS = new Set([
	"public", "private", "protected", "class", "void", "return", "int", "long",
	"boolean", "string", "true", "false", "null", "new", "if", "else", "for", "while",
]);

interface Segment {
	kind: "prose" | "code";
	text: string;
}

function fencedCodeInnerBody(block: string): string {
	const lines = block.split(/\r?\n/);
	if (lines.length <= 2) return "";
	return lines.slice(1, -1).join("\n");
}

function isExemptCodeBlock(block: string): boolean {
	const lines = block.split(/\r?\n/);
	const bodyLines = lines.length <= 2 ? 0 : lines.slice(1, -1).length;
	return bodyLines <= MAX_EXEMPT_CODE_BLOCK_LINES;
}

function splitCodeSegments(text: string): Segment[] {
	const segments: Segment[] = [];
	let lastIndex = 0;
	FENCED_CODE_RE.lastIndex = 0;
	let match: RegExpExecArray | null;
	while ((match = FENCED_CODE_RE.exec(text)) !== null) {
		if (match.index > lastIndex) {
			segments.push({ kind: "prose", text: text.slice(lastIndex, match.index) });
		}
		segments.push({ kind: "code", text: match[0] });
		lastIndex = match.index + match[0].length;
	}
	if (lastIndex < text.length) {
		segments.push({ kind: "prose", text: text.slice(lastIndex) });
	}
	return segments;
}

/**
 * Strips fenced code blocks <= 10 body lines (exempt per REQ-003).
 * Larger fenced code blocks (> 10 lines) retain their body words so they count
 * toward the 125-word ceiling.
 */
export function stripFencedCodeBlocks(text: string): string {
	return text.replace(FENCED_CODE_RE, (block) =>
		isExemptCodeBlock(block) ? " " : ` ${fencedCodeInnerBody(block)} `,
	);
}

export function countProseWords(text: string): number {
	const prose = stripFencedCodeBlocks(text).trim();
	if (!prose) return 0;
	return prose.split(/\s+/).filter(Boolean).length;
}

export function countActionableQuestions(text: string): number {
	const withoutFenced = stripFencedCodeBlocks(text);
	const withoutInlineCode = withoutFenced.replace(INLINE_CODE_RE, " ");
	const matches = withoutInlineCode.match(/\?+/g);
	return matches ? matches.length : 0;
}

function normalizeCodeText(raw: string): string {
	return raw
		.replace(/\/\/[^\n]*/g, " ")
		.replace(/\/\*[\s\S]*?\*\//g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.toLowerCase();
}

function extractCodeTokens(raw: string): string[] {
	const cleaned = raw
		.replace(/\/\/[^\n]*/g, " ")
		.replace(/\/\*[\s\S]*?\*\//g, " ");
	const matches = cleaned.match(/[A-Za-z_][A-Za-z0-9_]*|\d+|==|!=|<=|>=|&&|\|\||->|::/g);
	return matches ? matches.map((t) => t.toLowerCase()) : [];
}

function extractSolutionSnippets(modelSolution: string): string[] {
	const snippets = new Set<string>();
	const fullNorm = normalizeCodeText(modelSolution);
	if (fullNorm.length >= 8) {
		snippets.add(fullNorm);
	}
	for (const rawLine of modelSolution.split(/\r?\n/)) {
		const stripped = rawLine.trim();
		if (!stripped || stripped === "{" || stripped === "}") continue;
		const norm = normalizeCodeText(stripped);
		if (norm.length >= 12) {
			snippets.add(norm);
		}
		// Extract key expressions (return statements, assignments, method signatures)
		const returnMatch = stripped.match(/\breturn\s+([^;]+);?/i);
		if (returnMatch && normalizeCodeText(returnMatch[0]).length >= 8) {
			snippets.add(normalizeCodeText(returnMatch[0]));
		}
	}
	return [...snippets];
}

function findTokenWindowMatch(draftTokens: readonly string[], solutionTokens: readonly string[]): string | null {
	const windowSize = 4;
	if (solutionTokens.length < windowSize || draftTokens.length < windowSize) return null;
	for (let i = 0; i <= solutionTokens.length - windowSize; i++) {
		const window = solutionTokens.slice(i, i + windowSize);
		const hasNonBoilerplate = window.some((tok) => tok.length >= 2 && !JAVA_BOILERPLATE_TOKENS.has(tok));
		if (!hasNonBoilerplate) continue;
		for (let j = 0; j <= draftTokens.length - windowSize; j++) {
			let allMatch = true;
			for (let k = 0; k < windowSize; k++) {
				if (draftTokens[j + k] !== window[k]) {
					allMatch = false;
					break;
				}
			}
			if (allMatch) return window.join(" ");
		}
	}
	return null;
}

function detectAnswerLeak(
	draftText: string,
	modelSolution?: string,
	forbiddenTokens?: readonly string[],
): string | null {
	const normDraft = normalizeCodeText(draftText);

	if (forbiddenTokens && forbiddenTokens.length > 0) {
		for (const token of forbiddenTokens) {
			const normTok = normalizeCodeText(token);
			if (normTok.length > 0 && normDraft.includes(normTok)) {
				return `Matched forbidden token: "${token}"`;
			}
		}
	}

	if (!modelSolution || modelSolution.trim().length === 0) return null;

	const snippets = extractSolutionSnippets(modelSolution);
	for (const snippet of snippets) {
		if (normDraft.includes(snippet)) {
			return `Matched normalized solution snippet: "${snippet.slice(0, 60)}"`;
		}
	}

	const solTokens = extractCodeTokens(modelSolution);
	const draftTokens = extractCodeTokens(draftText);
	const windowHit = findTokenWindowMatch(draftTokens, solTokens);
	if (windowHit) {
		return `Matched solution token sequence: "${windowHit}"`;
	}

	return null;
}

function hasMixedVerdictAction(draftText: string): string | null {
	const prose = stripFencedCodeBlocks(draftText);
	const paragraphs = prose
		.split(/\n\s*\n/)
		.map((p) => p.trim())
		.filter(Boolean);

	for (const paragraph of paragraphs) {
		if (!VERDICT_PREFIX_RE.test(paragraph)) continue;
		// Check whether the same paragraph ALSO contains a second sentence/action or question
		const withoutLead = paragraph.replace(VERDICT_PREFIX_RE, "").trim();
		const hasSentenceBreakThenAction = /[.!?\u2014]\s+\S/.test(paragraph) && ACTION_CUES_RE.test(paragraph);
		const hasQuestionInSameParagraph = /\?/.test(withoutLead);
		if (hasSentenceBreakThenAction || hasQuestionInSameParagraph) {
			return `Verdict and action combined without blank-line separation: "${paragraph.slice(0, 80)}"`;
		}
	}
	return null;
}

function hasDenseProseChunk(draftText: string): string | null {
	const segments = splitCodeSegments(draftText);
	for (const seg of segments) {
		if (seg.kind !== "prose") continue;
		const paragraphs = seg.text.split(/\n\s*\n/);
		for (const para of paragraphs) {
			const nonEmptyLines = para
				.split(/\r?\n/)
				.map((l) => l.trim())
				.filter(Boolean);
			if (nonEmptyLines.length > MAX_PROSE_PARAGRAPH_LINES) {
				return `Prose paragraph has ${nonEmptyLines.length} lines (limit ${MAX_PROSE_PARAGRAPH_LINES})`;
			}
		}
	}
	return null;
}

export function evaluatePolicyGate(input: PolicyCheckInput): PolicyCheckResult {
	const draft = input.draftText ?? "";
	const wordCount = countProseWords(draft);
	const questionCount = countActionableQuestions(draft);
	const violations: PolicyViolation[] = [];

	const leakGated = compareHintRungs(input.rungCeiling, "H6") < 0;

	if (leakGated) {
		const leakDetail = detectAnswerLeak(draft, input.modelSolution, input.forbiddenTokens);
		if (leakDetail) {
			violations.push({ code: "ANSWER_LEAK_EXACT", detail: leakDetail });
		}
	}

	if (input.adhdMode) {
		if (wordCount > MAX_PROSE_WORDS) {
			violations.push({
				code: "WORD_LIMIT_EXCEEDED",
				detail: `Prose has ${wordCount} words (limit ${MAX_PROSE_WORDS})`,
			});
		}
		if (questionCount > 1) {
			violations.push({
				code: "MULTI_QUESTION_TURN",
				detail: `Draft contains ${questionCount} actionable questions (limit 1)`,
			});
		}
		const trimmed = draft.trimStart();
		if (trimmed.length > 0 && SYCOPHANTIC_OPENER_RE.test(trimmed)) {
			violations.push({
				code: "SYCOPHANTIC_OPENER",
				detail: `Hollow flattery opener detected: "${trimmed.slice(0, 40)}"`,
			});
		}
		const mixedDetail = hasMixedVerdictAction(draft);
		if (mixedDetail) {
			violations.push({
				code: "MIXED_VERDICT_ACTION",
				detail: mixedDetail,
			});
		}
		if (leakGated && input.turnIndex <= 1) {
			const proseOnly = stripFencedCodeBlocks(draft);
			if (TURN1_SPOILER_RE.test(proseOnly)) {
				violations.push({
					code: "TURN1_OUTLINE_SPOILER",
					detail: "Turn-1 draft reveals the locked conclusion or solution outline",
				});
			}
		}
		const denseDetail = hasDenseProseChunk(draft);
		if (denseDetail) {
			violations.push({
				code: "CHUNK_TOO_DENSE",
				detail: denseDetail,
			});
		}
	}

	return {
		passed: violations.length === 0,
		wordCount,
		questionCount,
		violations,
	};
}

function escapeRegExp(literal: string): string {
	return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function truncateProseToWordLimit(text: string, limit: number): string {
	if (countProseWords(text) <= limit) return text;
	const segments = splitCodeSegments(text);
	let remaining = limit;
	const out: string[] = [];

	for (const seg of segments) {
		if (seg.kind === "code" && isExemptCodeBlock(seg.text)) {
			out.push(seg.text);
			continue;
		}
		if (remaining <= 0) continue;
		const sourceText = seg.kind === "code" ? fencedCodeInnerBody(seg.text) : seg.text;
		const words = sourceText.trim().split(/\s+/).filter(Boolean);
		if (words.length <= remaining) {
			out.push(seg.text);
			remaining -= words.length;
		} else {
			const kept = words.slice(0, remaining).join(" ");
			// Trim cleanly to last sentence boundary if it keeps >= 50% of the budget
			const lastStop = Math.max(kept.lastIndexOf(". "), kept.lastIndexOf("? "), kept.lastIndexOf("! "));
			const clean = lastStop >= Math.floor(kept.length * 0.5)
				? kept.slice(0, lastStop + 1)
				: `${kept.replace(/[,;:\-]+$/, "")}...`;
			out.push(clean);
			remaining = 0;
		}
	}
	return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Deterministic fallback redaction (used on violation #2 or provider refusal).
 * Guarantees:
 *   - Leaked spans replaced with `[REDACTED: solve step first]`
 *   - Final prose word count strictly <= 125 words
 *   - Sycophantic opener stripped, split layout enforced, <= 1 question retained
 */
export function applyFallbackRedaction(
	draftText: string,
	violations: readonly PolicyViolation[],
	options: FallbackRedactionOptions = {},
): string {
	const codes = new Set(violations.map((v) => v.code));
	let out = draftText.trim();

	if (codes.has("SYCOPHANTIC_OPENER")) {
		out = out
			.replace(/^(?:\*\*|__|\*)?[^.!?\n]{1,60}[.!?\u2014]\s*/, (lead) =>
				SYCOPHANTIC_OPENER_RE.test(lead.trim()) ? "" : lead,
			)
			.trim();
		if (SYCOPHANTIC_OPENER_RE.test(out)) {
			out = out.replace(SYCOPHANTIC_OPENER_RE, "").trim();
		}
	}

	if (codes.has("ANSWER_LEAK_EXACT") || codes.has("TURN1_OUTLINE_SPOILER")) {
		let redactedAny = false;

		if (options.forbiddenTokens) {
			for (const tok of options.forbiddenTokens) {
				if (!tok.trim()) continue;
				const re = new RegExp(escapeRegExp(tok.trim()), "gi");
				if (re.test(out)) {
					out = out.replace(re, REDACTION_MARKER);
					redactedAny = true;
				}
			}
		}

		if (options.modelSolution && options.modelSolution.trim().length > 0) {
			const solTokens = extractCodeTokens(options.modelSolution);
			// Replace fenced code blocks that contain leaked solution content
			out = out.replace(FENCED_CODE_RE, (block) => {
				if (detectAnswerLeak(block, options.modelSolution, options.forbiddenTokens)) {
					redactedAny = true;
					return REDACTION_MARKER;
				}
				return block;
			});

			// Replace individual lines that match solution snippets or token windows
			const snippets = extractSolutionSnippets(options.modelSolution);
			const lines = out.split(/\r?\n/);
			const replacedLines = lines.map((line) => {
				const normLine = normalizeCodeText(line);
				if (!normLine) return line;
				const hitsSnippet = snippets.some((s) => normLine.includes(s));
				const hitsWindow = !hitsSnippet && findTokenWindowMatch(extractCodeTokens(line), solTokens) !== null;
				if (hitsSnippet || hitsWindow) {
					redactedAny = true;
					return REDACTION_MARKER;
				}
				return line;
			});
			out = replacedLines.join("\n");
		}

		if (codes.has("TURN1_OUTLINE_SPOILER")) {
			out = out.replace(TURN1_SPOILER_RE, () => {
				redactedAny = true;
				return REDACTION_MARKER;
			});
		}

		if (!redactedAny) {
			out = REDACTION_MARKER;
		} else if (
			codes.has("ANSWER_LEAK_EXACT") &&
			detectAnswerLeak(out, options.modelSolution, options.forbiddenTokens) !== null
		) {
			// Fail closed if a multi-line prose leak survived line-level redaction.
			out = REDACTION_MARKER;
		}
	}

	if (codes.has("MIXED_VERDICT_ACTION")) {
		const paragraphs = out.split(/\n\s*\n/);
		out = paragraphs
			.map((para) => {
				const trimmed = para.trim();
				if (!VERDICT_PREFIX_RE.test(trimmed)) return para;
				const splitIdx = trimmed.search(/[.!\u2014]\s+/);
				if (splitIdx !== -1) {
					const head = trimmed.slice(0, splitIdx + 1).trim();
					const tail = trimmed.slice(splitIdx + 1).trim();
					if (tail.length > 0) return `${head}\n\n${tail}`;
				}
				return para;
			})
			.join("\n\n");
	}

	if (codes.has("MULTI_QUESTION_TURN")) {
		let seenQuestion = false;
		out = out
			.split(/(```[\s\S]*?```|`[^`\n]+`)/g)
			.map((part) => {
				if (part.startsWith("`")) return part;
				return part.replace(/\?+/g, () => {
					if (!seenQuestion) {
						seenQuestion = true;
						return "?";
					}
					return ".";
				});
			})
			.join("");
	}

	if (codes.has("CHUNK_TOO_DENSE")) {
		const segments = splitCodeSegments(out);
		out = segments
			.map((seg) => {
				if (seg.kind === "code") return seg.text;
				return seg.text
					.split(/\n\s*\n/)
					.map((para) => {
						const lines = para.split(/\r?\n/).filter((l) => l.trim().length > 0);
						if (lines.length <= MAX_PROSE_PARAGRAPH_LINES) return para;
						const chunks: string[] = [];
						for (let i = 0; i < lines.length; i += 4) {
							chunks.push(lines.slice(i, i + 4).join("\n"));
						}
						return chunks.join("\n\n");
					})
					.join("\n\n");
			})
			.join("");
	}

	// Always enforce the <= 125 prose-word ceiling
	out = truncateProseToWordLimit(out, MAX_PROSE_WORDS);

	// If ANSWER_LEAK_EXACT was triggered, guarantee REDACTION_MARKER survives truncation
	if (codes.has("ANSWER_LEAK_EXACT") && !out.includes(REDACTION_MARKER)) {
		const markerWords = countProseWords(REDACTION_MARKER);
		const prefix = truncateProseToWordLimit(out, Math.max(0, MAX_PROSE_WORDS - markerWords));
		out = prefix ? `${prefix}\n\n${REDACTION_MARKER}` : REDACTION_MARKER;
	}

	return out.trim();
}
