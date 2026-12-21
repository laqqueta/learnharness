/**
 * Pure Java/DSA Verification Request Validation & Anti-Crutch Input Gate
 * (REQ-020, REQ-021, REQ-022, SPEC.md §4.5, ADR-003).
 *
 * Pure TypeScript only — zero I/O, zero implicit Date.now().
 */

export type JavaToolAction = "compile_and_run" | "javap_inspect" | "junit_or_assert";
export type JavaJavapFlag = "-c" | "-p" | "-v" | "-l";
export type JavaIsolationTier = "bwrap_net_fs" | "unshare_net" | "process_hardened_only";
export type JavaVerificationStatus =
	| "passed"
	| "compile_error"
	| "runtime_error"
	| "timeout"
	| "blocked_env";

export interface JavaVerificationRequest {
	attemptId: string;
	action: JavaToolAction;
	className: string; // validated /^[A-Z][A-Za-z0-9_]{0,63}$/
	learnerSource: string; // <= 64 KiB
	harnessSource?: string; // <= 64 KiB
	javapFlags?: ReadonlyArray<JavaJavapFlag>;
	timeoutMs?: number; // clamped [1000, 15000]
}

export interface JavaVerificationResult {
	status: JavaVerificationStatus;
	isolationTier: JavaIsolationTier;
	isolationNotice?: string; // mandatory visible warning if degraded
	exitCode: number | null;
	stdout: string; // <= 64 KiB UTF-8 safe
	stderr: string; // <= 64 KiB UTF-8 safe
	truncated: boolean;
	durationMs: number;
}

export const JAVA_CLASS_NAME_RE = /^[A-Z][A-Za-z0-9_]{0,63}$/;
export const ALLOWED_JAVA_ACTIONS: ReadonlySet<JavaToolAction> = new Set([
	"compile_and_run",
	"javap_inspect",
	"junit_or_assert",
]);
export const ALLOWED_JAVAP_FLAGS: ReadonlySet<JavaJavapFlag> = new Set(["-c", "-p", "-v", "-l"]);
export const JAVA_SOURCE_MAX_BYTES = 64 * 1024;
export const JAVA_OUTPUT_MAX_BYTES = 64 * 1024;
export const JAVA_TIMEOUT_MIN_MS = 1_000;
export const JAVA_TIMEOUT_MAX_MS = 15_000;
export const JAVA_TIMEOUT_DEFAULT_MS = 5_000;

function utf8ByteLength(text: string): number {
	return new TextEncoder().encode(text).length;
}

const FORBIDDEN_BINARY_FIELDS = ["program", "executable", "binary", "command", "cmd", "shell"] as const;

export type JavaTypeDeclKind = "class" | "interface" | "enum" | "record" | "@interface";

export interface JavaTypeDeclaration {
	kind: JavaTypeDeclKind;
	name: string;
	isPublic: boolean;
	depth: number;
}

const JAVA_IDENT_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const JAVA_HEX4_RE = /^[0-9A-Fa-f]{4}$/;

/**
 * Decode JLS §3.3 Java Unicode escapes (`\u+XXXX`) before lexical tokenization.
 * Only an odd number of immediately preceding backslashes triggers translation,
 * and decoded output is never re-scanned (`\u005cu0054` yields `\u0054`, not `T`).
 */
function decodeJavaUnicodeEscapes(source: string): string {
	if (!source.includes("\\u")) return source;
	let out = "";
	const len = source.length;
	let i = 0;

	while (i < len) {
		if (source[i] !== "\\") {
			out += source[i]!;
			i += 1;
			continue;
		}
		let slashes = 0;
		while (i + slashes < len && source[i + slashes] === "\\") {
			slashes += 1;
		}
		if (slashes % 2 === 1 && source[i + slashes] === "u") {
			let j = i + slashes;
			while (j < len && source[j] === "u") j += 1;
			const hex = source.slice(j, j + 4);
			if (hex.length === 4 && JAVA_HEX4_RE.test(hex)) {
				if (slashes > 1) out += "\\".repeat(slashes - 1);
				out += String.fromCharCode(Number.parseInt(hex, 16));
				i = j + 4;
				continue;
			}
		}
		out += "\\".repeat(slashes);
		i += slashes;
	}

	return out;
}

function tokenizeJavaSource(rawSource: string): string[] {
	const source = decodeJavaUnicodeEscapes(rawSource);
	const tokens: string[] = [];
	const len = source.length;
	let i = 0;

	while (i < len) {
		const ch = source[i]!;
		// Whitespace
		if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f") {
			i += 1;
			continue;
		}
		// Line comment: // ...
		if (ch === "/" && source[i + 1] === "/") {
			i += 2;
			while (i < len && source[i] !== "\n") i += 1;
			continue;
		}
		// Block comment: /* ... */
		if (ch === "/" && source[i + 1] === "*") {
			i += 2;
			while (i < len && !(source[i] === "*" && source[i + 1] === "/")) i += 1;
			i = Math.min(len, i + 2);
			continue;
		}
		// Java text block: """ ... """ (respecting backslash escapes like \" and \\)
		if (ch === '"' && source[i + 1] === '"' && source[i + 2] === '"') {
			i += 3;
			while (i < len) {
				if (source[i] === "\\") {
					i += 2;
					continue;
				}
				if (source[i] === '"' && source[i + 1] === '"' && source[i + 2] === '"') {
					i += 3;
					break;
				}
				i += 1;
			}
			tokens.push("<LIT>");
			continue;
		}
		// Regular string literal: "..."
		if (ch === '"') {
			i += 1;
			while (i < len) {
				if (source[i] === "\\") {
					i += 2;
					continue;
				}
				if (source[i] === '"') {
					i += 1;
					break;
				}
				if (source[i] === "\n" || source[i] === "\r") break;
				i += 1;
			}
			tokens.push("<LIT>");
			continue;
		}
		// Character literal: '...'
		if (ch === "'") {
			i += 1;
			while (i < len) {
				if (source[i] === "\\") {
					i += 2;
					continue;
				}
				if (source[i] === "'") {
					i += 1;
					break;
				}
				if (source[i] === "\n" || source[i] === "\r") break;
				i += 1;
			}
			tokens.push("<LIT>");
			continue;
		}
		// Method reference operator ::
		if (ch === ":" && source[i + 1] === ":") {
			tokens.push("::");
			i += 2;
			continue;
		}
		// Identifier / keyword
		if (/[A-Za-z_$]/.test(ch)) {
			let end = i + 1;
			while (end < len && /[A-Za-z0-9_$]/.test(source[end]!)) end += 1;
			tokens.push(source.slice(i, end));
			i = end;
			continue;
		}
		tokens.push(ch);
		i += 1;
	}

	return tokens;
}

/**
 * Lexically scan Java source (stripping comments, string/char literals, and
 * text blocks) and collect every declared Java type (`class`, `interface`,
 * `enum`, `record`, `@interface`) along with its `public` modifier and brace depth.
 */
export function extractJavaTypeDeclarations(source: string): JavaTypeDeclaration[] {
	const tokens = tokenizeJavaSource(source);
	const declarations: JavaTypeDeclaration[] = [];
	let braceDepth = 0;
	let parenDepth = 0;
	let sawPublic = false;

	const isIdent = (tok: string | undefined): tok is string =>
		tok !== undefined && JAVA_IDENT_RE.test(tok);

	for (let idx = 0; idx < tokens.length; idx += 1) {
		const tok = tokens[idx]!;
		const prev = idx > 0 ? tokens[idx - 1] : undefined;
		const next = tokens[idx + 1];
		const next2 = tokens[idx + 2];

		if (tok === "(") {
			parenDepth += 1;
			continue;
		}
		if (tok === ")") {
			parenDepth = Math.max(0, parenDepth - 1);
			continue;
		}
		if (tok === "{") {
			braceDepth += 1;
			if (parenDepth === 0) sawPublic = false;
			continue;
		}
		if (tok === "}") {
			braceDepth = Math.max(0, braceDepth - 1);
			if (parenDepth === 0) sawPublic = false;
			continue;
		}
		if (tok === ";") {
			if (parenDepth === 0) sawPublic = false;
			continue;
		}
		if (tok === "public" && parenDepth === 0) {
			sawPublic = true;
			continue;
		}
		if (tok === "@" && next === "interface" && isIdent(next2)) {
			declarations.push({
				kind: "@interface",
				name: next2,
				isPublic: sawPublic,
				depth: braceDepth,
			});
			sawPublic = false;
			idx += 2;
			continue;
		}
		if (
			(tok === "class" || tok === "interface" || tok === "enum") &&
			prev !== "." &&
			prev !== "::" &&
			isIdent(next)
		) {
			declarations.push({
				kind: tok,
				name: next,
				isPublic: sawPublic,
				depth: braceDepth,
			});
			sawPublic = false;
			idx += 1;
			continue;
		}
		if (
			tok === "record" &&
			prev !== "." &&
			prev !== "::" &&
			isIdent(next) &&
			(next2 === "(" || next2 === "<")
		) {
			declarations.push({
				kind: "record",
				name: next,
				isPublic: sawPublic,
				depth: braceDepth,
			});
			sawPublic = false;
			idx += 1;
			continue;
		}
	}

	return declarations;
}

export function extractHarnessClassName(harnessSource: string): string | null {
	const declarations = extractJavaTypeDeclarations(harnessSource);
	if (declarations.length === 0) return null;
	const runnableKind = (kind: JavaTypeDeclKind) =>
		kind === "class" || kind === "record" || kind === "enum";
	const primary =
		declarations.find((d) => d.depth === 0 && d.isPublic && runnableKind(d.kind)) ??
		declarations.find((d) => d.depth === 0 && d.isPublic) ??
		declarations.find((d) => d.depth === 0 && runnableKind(d.kind)) ??
		declarations.find((d) => d.depth === 0) ??
		declarations[0]!;
	return primary.name;
}

export function validateJavaVerificationRequest(
	raw: unknown,
): { ok: true; request: JavaVerificationRequest } | { ok: false; status: 400; error: string } {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
		return { ok: false, status: 400, error: "Java verification payload must be a JSON object." };
	}
	const obj = raw as Record<string, unknown>;

	for (const forbidden of FORBIDDEN_BINARY_FIELDS) {
		if (obj[forbidden] !== undefined) {
			return {
				ok: false,
				status: 400,
				error: `Arbitrary executable field "${forbidden}" is strictly forbidden; only allowlisted javac/javap/java actions are permitted.`,
			};
		}
	}

	const attemptId = typeof obj.attemptId === "string" ? obj.attemptId.trim() : "";
	if (attemptId.length === 0 || attemptId.length > 128) {
		return { ok: false, status: 400, error: "attemptId must be a non-empty string (<= 128 chars)." };
	}

	if (typeof obj.action !== "string" || !ALLOWED_JAVA_ACTIONS.has(obj.action as JavaToolAction)) {
		return {
			ok: false,
			status: 400,
			error: `Unsupported Java tool action: ${String(obj.action)}. Allowed: compile_and_run, javap_inspect, junit_or_assert.`,
		};
	}
	const action = obj.action as JavaToolAction;

	if (typeof obj.className !== "string" || !JAVA_CLASS_NAME_RE.test(obj.className)) {
		return {
			ok: false,
			status: 400,
			error: `Invalid className "${String(obj.className)}": must match /^[A-Z][A-Za-z0-9_]{0,63}$/ (no path traversal or package separators).`,
		};
	}

	if (typeof obj.learnerSource !== "string" || obj.learnerSource.trim().length === 0) {
		return { ok: false, status: 400, error: "learnerSource must be a non-empty Java source string." };
	}
	if (utf8ByteLength(obj.learnerSource) > JAVA_SOURCE_MAX_BYTES) {
		return {
			ok: false,
			status: 400,
			error: `learnerSource exceeds ${JAVA_SOURCE_MAX_BYTES} bytes (64 KiB) limit.`,
		};
	}

	let harnessSource: string | undefined;
	if (obj.harnessSource !== undefined) {
		if (typeof obj.harnessSource !== "string") {
			return { ok: false, status: 400, error: "harnessSource must be a string." };
		}
		if (utf8ByteLength(obj.harnessSource) > JAVA_SOURCE_MAX_BYTES) {
			return {
				ok: false,
				status: 400,
				error: `harnessSource exceeds ${JAVA_SOURCE_MAX_BYTES} bytes (64 KiB) limit.`,
			};
		}
		if (obj.harnessSource.trim().length > 0) {
			harnessSource = obj.harnessSource;
			const harnessDecls = extractJavaTypeDeclarations(harnessSource);
			for (const decl of harnessDecls) {
				if (!JAVA_CLASS_NAME_RE.test(decl.name)) {
					return {
						ok: false,
						status: 400,
						error: `Invalid harness ${decl.kind} name "${decl.name}": must match /^[A-Z][A-Za-z0-9_]{0,63}$/.`,
					};
				}
				if (decl.name === obj.className) {
					return {
						ok: false,
						status: 400,
						error: `harnessSource ${decl.kind} "${decl.name}" collides with learner className "${obj.className}". Use a distinct harness type name.`,
					};
				}
			}
		}
	}

	let javapFlags: JavaJavapFlag[] | undefined;
	if (obj.javapFlags !== undefined) {
		if (!Array.isArray(obj.javapFlags)) {
			return { ok: false, status: 400, error: "javapFlags must be an array of allowlisted flags (-c, -p, -v, -l)." };
		}
		const validated: JavaJavapFlag[] = [];
		for (const flag of obj.javapFlags) {
			if (typeof flag !== "string" || !ALLOWED_JAVAP_FLAGS.has(flag as JavaJavapFlag)) {
				return {
					ok: false,
					status: 400,
					error: `Disallowed javap flag "${String(flag)}". Only -c, -p, -v, -l are permitted.`,
				};
			}
			if (!validated.includes(flag as JavaJavapFlag)) {
				validated.push(flag as JavaJavapFlag);
			}
		}
		javapFlags = validated;
	}

	let timeoutMs = JAVA_TIMEOUT_DEFAULT_MS;
	if (obj.timeoutMs !== undefined) {
		if (typeof obj.timeoutMs !== "number" || !Number.isFinite(obj.timeoutMs)) {
			return { ok: false, status: 400, error: "timeoutMs must be a finite number." };
		}
		timeoutMs = Math.max(JAVA_TIMEOUT_MIN_MS, Math.min(JAVA_TIMEOUT_MAX_MS, Math.trunc(obj.timeoutMs)));
	}

	return {
		ok: true,
		request: {
			attemptId,
			action,
			className: obj.className,
			learnerSource: obj.learnerSource,
			...(harnessSource !== undefined ? { harnessSource } : {}),
			...(javapFlags !== undefined ? { javapFlags } : {}),
			timeoutMs,
		},
	};
}

// ─── Anti-Crutch Input Gate (REQ-022, EV-01) ─────────────────────────────────

export interface TracebackAnalysis {
	isTraceback: boolean;
	hasHypothesis: boolean;
	nonTracebackProse: string;
}

export interface AntiCrutchDecision {
	blocked: boolean;
	consecutiveDumps: number;
	prompt?: string;
}

const TRACEBACK_SIGNAL_PATTERNS: readonly RegExp[] = [
	/Exception in thread\s+"[^"]+"\s+[A-Za-z0-9_$.]+/i,
	/^\s*at\s+[A-Za-z0-9_$.]+\([^)]*\)/m,
	/^\s*Caused by:\s+[A-Za-z0-9_$.]+/m,
	/[A-Za-z0-9_$]+\.java:\d+:\s*error:/m,
	/Traceback \(most recent call last\):/i,
];

const TRACEBACK_LINE_PATTERNS: readonly RegExp[] = [
	/^\s*$/,
	/^\s*```.*$/,
	/^\s*Exception in thread\s+"[^"]+"/i,
	/^\s*at\s+[A-Za-z0-9_$.]+\([^)]*\)/,
	/^\s*Caused by:\s+/i,
	/^\s*\.\.\.\s*\d+\s+more\s*$/,
	/^\s*[A-Za-z0-9_$/.-]+\.java:\d+:\s*(?:error|warning|note):/i,
	/^\s*(?:symbol|location|required|found)\s*:/i,
	/^\s*\d+\s+errors?\s*$/i,
	/^\s*\^\s*$/,
	/^\s*Traceback \(most recent call last\):/i,
	/^\s*File\s+"[^"]+",\s*line\s+\d+/i,
	/^\s*[A-Za-z0-9_$.]+(?:Exception|Error)(?::.*)?$/,
];

const EMPTY_FILLER_RE = /^(?:help|fix|fix\s+this|fix\s+it|why|why\??|error|broken|please\s+fix|stuck|what\s+happened\??)[.!?\s]*$/i;

const HYPOTHESIS_SIGNAL_RE =
	/\b(?:i\s+think|because|hypothesis|probably|might\s+be|suspect|guess|reason|line\s+\d+|fails?\s+(?:when|on|at|because)|null\s+(?:because|since|when)|expected|instead\s+of|forgot|missing)\b/i;

const CARET_LINE_RE = /^\s*\^\s*$/;
const COMPILER_OR_PY_LOCATION_RE =
	/^(?:\s*[A-Za-z0-9_$/.-]+\.java:\d+:\s*(?:error|warning|note):|\s*File\s+"[^"]+",\s*line\s+\d+)/i;

export function analyzeTracebackSubmission(text: string): TracebackAnalysis {
	const normalized = text.replace(/\r\n/g, "\n").trim();
	if (normalized.length === 0) {
		return { isTraceback: false, hasHypothesis: false, nonTracebackProse: "" };
	}

	const isTraceback = TRACEBACK_SIGNAL_PATTERNS.some((re) => re.test(normalized));
	if (!isTraceback) {
		return { isTraceback: false, hasHypothesis: true, nonTracebackProse: normalized };
	}

	const rawLines = normalized.split("\n");
	const proseLines: string[] = [];
	for (let i = 0; i < rawLines.length; i++) {
		const rawLine = rawLines[i]!;
		const trimmed = rawLine.trim();
		const prevLine = i > 0 ? rawLines[i - 1]! : "";
		const nextLine = i + 1 < rawLines.length ? rawLines[i + 1]! : "";

		if (TRACEBACK_LINE_PATTERNS.some((re) => re.test(trimmed))) continue;
		if (EMPTY_FILLER_RE.test(trimmed)) continue;
		// Skip compiler/interpreter echoed source line immediately above a `^` caret
		// or indented directly beneath a `Foo.java:N: error:` / Python `File "...", line N` frame.
		if (CARET_LINE_RE.test(nextLine)) continue;
		if (COMPILER_OR_PY_LOCATION_RE.test(prevLine) && /^\s+/.test(rawLine)) continue;

		proseLines.push(trimmed);
	}

	const nonTracebackProse = proseLines.join(" ").trim();
	const hasHypothesis =
		nonTracebackProse.length >= 16 || HYPOTHESIS_SIGNAL_RE.test(nonTracebackProse);

	return {
		isTraceback: true,
		hasHypothesis,
		nonTracebackProse,
	};
}

export const ANTI_CRUTCH_INTERCEPT_PROMPT =
	'Anti-Crutch Check: You pasted raw tracebacks back-to-back without a hypothesis. Add a 1-line guess or identify the exact failing line (for example: "I think ref is null on line 4 because...") before requesting help.';

/**
 * Intercepts >= 2 consecutive raw stack-trace/compiler error pastes with empty
 * hypothesis before LLM dispatch (REQ-022). Any paste accompanied by a 1-line
 * hypothesis is allowed through immediately.
 */
export function evaluateAntiCrutchGate(input: {
	currentText: string;
	priorUserTexts: readonly string[];
	threshold?: number;
}): AntiCrutchDecision {
	const threshold = Math.max(1, input.threshold ?? 2);
	const current = analyzeTracebackSubmission(input.currentText);
	if (!current.isTraceback || current.hasHypothesis) {
		return { blocked: false, consecutiveDumps: 0 };
	}

	let consecutive = 1;
	for (let i = input.priorUserTexts.length - 1; i >= 0; i--) {
		const prior = analyzeTracebackSubmission(input.priorUserTexts[i]!);
		if (prior.isTraceback && !prior.hasHypothesis) {
			consecutive += 1;
		} else {
			break;
		}
	}

	if (consecutive >= threshold) {
		return {
			blocked: true,
			consecutiveDumps: consecutive,
			prompt: ANTI_CRUTCH_INTERCEPT_PROMPT,
		};
	}

	return { blocked: false, consecutiveDumps: consecutive };
}
