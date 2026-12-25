#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const MIN_TOMBSTONE_COUNT = 103;
const BASELINE_RETIRED_TOKENS = Object.freeze([
	"claude-code",
	"chatgpt",
	"github-copilot",
	"xai-subscription",
	"custom-provider",
	"CUSTOM_OPENAI_API_KEY",
	"openrouter",
	"openai-codex",
	"bedrock-converse-stream",
	"anthropic-messages",
	"google-generative-ai",
	"builtinProviders",
	"OPENAI_API_KEY",
	"GROQ_API_KEY",
]);

const SKIP_DIRS = new Set([".git", ".next", "node_modules", "dist", ".codegraph"]);

class UsageOrManifestError extends Error {
	constructor(message) {
		super(message);
		this.name = "UsageOrManifestError";
	}
}

export function parseArgs(argv) {
	const opts = {
		base: "origin/main",
		preSync: undefined,
		root: process.cwd(),
		manifest: undefined,
		json: false,
	};
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "--json") {
			opts.json = true;
			continue;
		}
		if (arg === "--base" || arg === "--pre-sync" || arg === "--root" || arg === "--manifest") {
			if (i + 1 >= argv.length) {
				throw new UsageOrManifestError(`Missing value for ${arg}`);
			}
			const val = argv[++i];
			if (!val || val.trim().length === 0 || val.startsWith("--")) {
				throw new UsageOrManifestError(`Invalid value for ${arg}: ${JSON.stringify(val)}`);
			}
			if (arg === "--base") opts.base = val;
			else if (arg === "--pre-sync") opts.preSync = val;
			else if (arg === "--root") opts.root = path.resolve(val);
			else if (arg === "--manifest") opts.manifest = path.resolve(val);
			continue;
		}
		throw new UsageOrManifestError(`Unknown argument: ${arg}`);
	}
	if (!fs.existsSync(opts.root) || !fs.statSync(opts.root).isDirectory()) {
		throw new UsageOrManifestError(`Root directory does not exist: ${opts.root}`);
	}
	return opts;
}

export function loadAndValidateManifest(manifestPath) {
	if (!fs.existsSync(manifestPath)) {
		throw new UsageOrManifestError(`Manifest not found: ${manifestPath}`);
	}
	let raw;
	try {
		raw = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
	} catch (err) {
		throw new UsageOrManifestError(`Invalid JSON in manifest ${manifestPath}: ${err.message}`);
	}
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
		throw new UsageOrManifestError("Manifest root must be a JSON object");
	}
	if (raw.version !== 1) {
		throw new UsageOrManifestError(`Unsupported manifest version: ${JSON.stringify(raw.version)} (expected 1)`);
	}
	if (typeof raw.baselinePreSyncRef !== "string" || !raw.baselinePreSyncRef.trim()) {
		throw new UsageOrManifestError("Manifest missing non-empty baselinePreSyncRef");
	}
	if (typeof raw.goldenFixturesRef !== "string" || !raw.goldenFixturesRef.trim()) {
		throw new UsageOrManifestError("Manifest missing non-empty goldenFixturesRef");
	}
	if (!Array.isArray(raw.retiredPathTombstones)) {
		throw new UsageOrManifestError("Manifest retiredPathTombstones must be an array");
	}
	const uniqueTombstones = new Set();
	for (const p of raw.retiredPathTombstones) {
		if (typeof p !== "string" || !p.trim() || p.startsWith("/") || p.includes("\\")) {
			throw new UsageOrManifestError(`Invalid tombstone path: ${JSON.stringify(p)}`);
		}
		uniqueTombstones.add(p);
	}
	if (uniqueTombstones.size < MIN_TOMBSTONE_COUNT) {
		throw new UsageOrManifestError(
			`Manifest monotonicity violation: retiredPathTombstones has ${uniqueTombstones.size} unique entries (minimum ${MIN_TOMBSTONE_COUNT})`,
		);
	}
	if (!Array.isArray(raw.retiredTokenPatterns) || raw.retiredTokenPatterns.length < BASELINE_RETIRED_TOKENS.length) {
		throw new UsageOrManifestError(
			`Manifest monotonicity violation: retiredTokenPatterns must contain at least ${BASELINE_RETIRED_TOKENS.length} patterns`,
		);
	}
	const tokenSet = new Set();
	for (const tok of raw.retiredTokenPatterns) {
		if (typeof tok !== "string" || !tok.trim()) {
			throw new UsageOrManifestError(`Invalid retiredTokenPatterns entry: ${JSON.stringify(tok)}`);
		}
		try {
			new RegExp(tok);
		} catch (err) {
			throw new UsageOrManifestError(`Invalid regex in retiredTokenPatterns (${tok}): ${err.message}`);
		}
		tokenSet.add(tok);
	}
	for (const requiredToken of BASELINE_RETIRED_TOKENS) {
		if (!tokenSet.has(requiredToken)) {
			throw new UsageOrManifestError(
				`Manifest monotonicity violation: missing baseline retired token ${JSON.stringify(requiredToken)}`,
			);
		}
	}
	for (const listKey of ["purgeScanRoots", "upstreamUnfreezePaths", "frozenAgentsMarkers"]) {
		if (!Array.isArray(raw[listKey]) || raw[listKey].length === 0 || !raw[listKey].every((v) => typeof v === "string" && v.trim().length > 0)) {
			throw new UsageOrManifestError(`Manifest ${listKey} must be a non-empty string array`);
		}
	}
	if (!Array.isArray(raw.protectedSeams) || raw.protectedSeams.length === 0) {
		throw new UsageOrManifestError("Manifest protectedSeams must be a non-empty array");
	}
	for (const seam of raw.protectedSeams) {
		if (
			!seam ||
			typeof seam !== "object" ||
			typeof seam.id !== "string" ||
			!seam.id.trim() ||
			typeof seam.file !== "string" ||
			!seam.file.trim() ||
			!Array.isArray(seam.requiredPatterns) ||
			seam.requiredPatterns.length === 0
		) {
			throw new UsageOrManifestError(`Invalid protectedSeams entry: ${JSON.stringify(seam)}`);
		}
		for (const pat of seam.requiredPatterns) {
			if (typeof pat !== "string" || !pat.length) {
				throw new UsageOrManifestError(`Invalid pattern in protectedSeam ${seam.id}`);
			}
			try {
				new RegExp(pat, "g");
			} catch (err) {
				throw new UsageOrManifestError(`Invalid regex in protectedSeam ${seam.id} (${pat}): ${err.message}`);
			}
		}
	}
	return raw;
}

function runGit(root, args, { encoding = "utf8" } = {}) {
	try {
		const stdout = execFileSync("git", args, {
			cwd: root,
			encoding,
			stdio: ["ignore", "pipe", "pipe"],
			maxBuffer: 32 * 1024 * 1024,
		});
		return { ok: true, status: 0, stdout, stderr: "" };
	} catch (err) {
		return {
			ok: false,
			status: typeof err.status === "number" ? err.status : 1,
			stdout: err.stdout ?? "",
			stderr: err.stderr ? String(err.stderr) : err.message,
		};
	}
}

function resolveCommit(root, ref) {
	const res = runGit(root, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
	return res.ok ? res.stdout.trim() : null;
}

/**
 * Strip JS/TS single-line (//) and block (/* * /) comments while preserving
 * string literals, template literals, and JSX closing tags.
 */
export function stripJsTsComments(source) {
	let out = "";
	let i = 0;
	const n = source.length;
	let lastNonWs = "";
	while (i < n) {
		const ch = source[i];
		const next = i + 1 < n ? source[i + 1] : "";

		// Single or double quoted string
		if (ch === "'" || ch === '"') {
			const quote = ch;
			out += ch;
			i++;
			while (i < n) {
				const c = source[i];
				out += c;
				i++;
				if (c === "\\" && i < n) {
					out += source[i];
					i++;
					continue;
				}
				if (c === quote) break;
			}
			lastNonWs = quote;
			continue;
		}

		// Template literal (preserve text; strip comments inside ${...} naturally? Keep template content intact)
		if (ch === "`") {
			out += ch;
			i++;
			let exprDepth = 0;
			while (i < n) {
				const c = source[i];
				if (c === "\\" && i + 1 < n) {
					out += c + source[i + 1];
					i += 2;
					continue;
				}
				if (exprDepth === 0 && c === "`") {
					out += c;
					i++;
					break;
				}
				if (c === "$" && source[i + 1] === "{") {
					exprDepth++;
					out += "${";
					i += 2;
					continue;
				}
				if (exprDepth > 0 && c === "}") {
					exprDepth--;
					out += c;
					i++;
					continue;
				}
				out += c;
				i++;
			}
			lastNonWs = "`";
			continue;
		}

		// Line comment
		if (ch === "/" && next === "/") {
			i += 2;
			while (i < n && source[i] !== "\n") {
				out += " ";
				i++;
			}
			continue;
		}

		// Block comment
		if (ch === "/" && next === "*") {
			out += "  ";
			i += 2;
			while (i < n) {
				if (source[i] === "*" && i + 1 < n && source[i + 1] === "/") {
					out += "  ";
					i += 2;
					break;
				}
				out += source[i] === "\n" ? "\n" : " ";
				i++;
			}
			continue;
		}

		// Regex literal heuristic: `/` after expression-starting punctuation (never after `<` JSX close tag)
		if (ch === "/" && next !== "/" && next !== "*" && "=(:,;!&|?{[}".includes(lastNonWs)) {
			// Scan ahead to see if a closing `/` exists on the same line (outside character classes)
			let j = i + 1;
			let inClass = false;
			let closed = false;
			while (j < n && source[j] !== "\n" && source[j] !== "\r") {
				const rc = source[j];
				if (rc === "\\") {
					j += 2;
					continue;
				}
				if (rc === "[") inClass = true;
				else if (rc === "]") inClass = false;
				else if (rc === "/" && !inClass) {
					closed = true;
					j++;
					break;
				}
				j++;
			}
			if (closed) {
				out += source.slice(i, j);
				i = j;
				lastNonWs = "/";
				continue;
			}
		}

		out += ch;
		if (!/\s/.test(ch)) lastNonWs = ch;
		i++;
	}
	return out;
}

export function checkAncestry(root, baseRef) {
	const violations = [];
	const baseSha = resolveCommit(root, baseRef);
	if (!baseSha) {
		violations.push(`Base ref ${JSON.stringify(baseRef)} does not resolve to a git commit`);
		return { id: "ancestry", ok: false, violations };
	}
	const headSha = resolveCommit(root, "HEAD");
	if (!headSha) {
		violations.push("HEAD does not resolve to a git commit");
		return { id: "ancestry", ok: false, violations };
	}
	const ancestor = runGit(root, ["merge-base", "--is-ancestor", baseSha, "HEAD"]);
	if (!ancestor.ok) {
		violations.push(`Base ref ${baseRef} (${baseSha.slice(0, 8)}) is NOT an ancestor of HEAD (${headSha.slice(0, 8)})`);
	}
	return { id: "ancestry", ok: violations.length === 0, violations };
}

export function checkTombstones(root, manifest) {
	const violations = [];
	const lsTree = runGit(root, ["ls-tree", "-r", "--name-only", "HEAD"]);
	const trackedSet = new Set(
		lsTree.ok
			? lsTree.stdout
					.split(/\r?\n/)
					.map((s) => s.trim())
					.filter(Boolean)
			: [],
	);
	if (!lsTree.ok) {
		violations.push(`git ls-tree failed: ${lsTree.stderr.trim()}`);
	}

	for (const relPath of manifest.retiredPathTombstones) {
		const absPath = path.join(root, relPath);
		const onDisk = fs.existsSync(absPath);
		const inHead = trackedSet.has(relPath);
		if (onDisk || inHead) {
			const where = [onDisk ? "working-tree" : null, inHead ? "git-HEAD" : null].filter(Boolean).join("+");
			violations.push(`Tombstoned retired path resurrected (${where}): ${relPath}`);
		}
	}
	return { id: "tombstones", ok: violations.length === 0, violations };
}

function walkFiles(dirAbs, rootAbs, out) {
	let entries;
	try {
		entries = fs.readdirSync(dirAbs, { withFileTypes: true });
	} catch {
		return;
	}
	for (const entry of entries) {
		if (SKIP_DIRS.has(entry.name)) continue;
		const full = path.join(dirAbs, entry.name);
		if (entry.isDirectory()) {
			walkFiles(full, rootAbs, out);
		} else if (entry.isFile()) {
			out.push(path.relative(rootAbs, full).split(path.sep).join("/"));
		}
	}
}

export function checkZeroResidue(root, manifest) {
	const violations = [];
	const combined = new RegExp(manifest.retiredTokenPatterns.map((p) => `(?:${p})`).join("|"));
	for (const scanRoot of manifest.purgeScanRoots) {
		const dirAbs = path.join(root, scanRoot);
		if (!fs.existsSync(dirAbs)) continue;
		const files = [];
		walkFiles(dirAbs, root, files);
		files.sort();
		for (const relPath of files) {
			const buf = fs.readFileSync(path.join(root, relPath));
			// Skip binary files containing NUL bytes
			if (buf.includes(0)) continue;
			const lines = buf.toString("utf8").split(/\r?\n/);
			for (let idx = 0; idx < lines.length; idx++) {
				const match = combined.exec(lines[idx]);
				if (match) {
					violations.push(`${relPath}:${idx + 1}: matched retired token ${JSON.stringify(match[0])}`);
				}
			}
		}
	}
	return { id: "zero-residue", ok: violations.length === 0, violations };
}

function extractBalanced(source, openIdx, openChar, closeChar) {
	let depth = 0;
	for (let i = openIdx; i < source.length; i++) {
		const ch = source[i];
		if (ch === "'" || ch === '"' || ch === "`") {
			const q = ch;
			i++;
			while (i < source.length) {
				if (source[i] === "\\") {
					i += 2;
					continue;
				}
				if (source[i] === q) break;
				i++;
			}
			continue;
		}
		if (ch === openChar) depth++;
		else if (ch === closeChar) {
			depth--;
			if (depth === 0) return source.slice(openIdx, i + 1);
		}
	}
	return null;
}

function parseStringOrArrayProp(objSource, propName) {
	const propRe = new RegExp(`(?:^|[,{\\s])(?:["']?${propName}["']?)\\s*:\\s*`);
	const m = propRe.exec(objSource);
	if (!m) return null;
	const start = m.index + m[0].length;
	const first = objSource[start];
	if (first === '"' || first === "'") {
		let end = start + 1;
		while (end < objSource.length) {
			if (objSource[end] === "\\") {
				end += 2;
				continue;
			}
			if (objSource[end] === first) return [objSource.slice(start + 1, end)];
			end++;
		}
		return null;
	}
	if (first === "[") {
		const arrText = extractBalanced(objSource, start, "[", "]");
		if (!arrText) return null;
		const items = [];
		const strRe = /"([^"\\]*(?:\\.[^"\\]*)*)"|'([^'\\]*(?:\\.[^'\\]*)*)'/g;
		let sm;
		while ((sm = strRe.exec(arrText)) !== null) {
			items.push(sm[1] ?? sm[2]);
		}
		return items;
	}
	return null;
}

function setEquals(actual, expected) {
	if (!actual) return false;
	const a = new Set(actual);
	const b = new Set(expected);
	if (a.size !== b.size) return false;
	for (const item of b) {
		if (!a.has(item)) return false;
	}
	return true;
}

export function checkEslintZones(root) {
	const violations = [];
	const configPath = path.join(root, "eslint.config.mjs");
	if (!fs.existsSync(configPath)) {
		violations.push("Missing eslint.config.mjs");
		return { id: "eslint-zones", ok: false, violations };
	}
	const stripped = stripJsTsComments(fs.readFileSync(configPath, "utf8"));
	const ruleMatch = /["']import\/no-restricted-paths["']\s*:\s*\[/.exec(stripped);
	if (!ruleMatch) {
		violations.push('eslint.config.mjs missing "import/no-restricted-paths" rule');
		return { id: "eslint-zones", ok: false, violations };
	}
	const ruleArray = extractBalanced(stripped, ruleMatch.index + ruleMatch[0].length - 1, "[", "]");
	if (!ruleArray) {
		violations.push('Malformed "import/no-restricted-paths" array in eslint.config.mjs');
		return { id: "eslint-zones", ok: false, violations };
	}
	const severityMatch = /^\[\s*(["']error["']|2)\s*,/.exec(ruleArray);
	if (!severityMatch) {
		violations.push('"import/no-restricted-paths" severity must be "error" (or 2)');
	}
	const zonesMatch = /\bzones\s*:\s*\[/.exec(ruleArray);
	if (!zonesMatch) {
		violations.push('Missing "zones" array inside "import/no-restricted-paths"');
		return { id: "eslint-zones", ok: false, violations };
	}
	const zonesArray = extractBalanced(ruleArray, zonesMatch.index + zonesMatch[0].length - 1, "[", "]");
	if (!zonesArray) {
		violations.push('Malformed "zones" array inside eslint.config.mjs');
		return { id: "eslint-zones", ok: false, violations };
	}

	const parsedZones = [];
	let idx = 1;
	while (idx < zonesArray.length - 1) {
		if (zonesArray[idx] === "{") {
			const objText = extractBalanced(zonesArray, idx, "{", "}");
			if (!objText) break;
			parsedZones.push({
				target: parseStringOrArrayProp(objText, "target"),
				from: parseStringOrArrayProp(objText, "from"),
				except: parseStringOrArrayProp(objText, "except"),
			});
			idx += objText.length;
			continue;
		}
		idx++;
	}

	const requiredZones = [
		{
			name: "components -> core barrel only",
			target: ["./components"],
			from: ["./src"],
			except: ["./core/index.ts"],
		},
		{
			name: "app -> core & server barrels only",
			target: ["./app"],
			from: ["./src"],
			except: ["./core/index.ts", "./server/index.ts"],
		},
		{
			name: "src/core forbids agent/server/store",
			target: ["./src/core"],
			from: ["./src/agent", "./src/server", "./src/store"],
			except: null,
		},
		{
			name: "src/agent forbids server/store",
			target: ["./src/agent"],
			from: ["./src/server", "./src/store"],
			except: null,
		},
	];

	for (const req of requiredZones) {
		const matched = parsedZones.some(
			(z) =>
				setEquals(z.target, req.target) &&
				setEquals(z.from, req.from) &&
				(req.except === null ? z.except === null || z.except.length === 0 : setEquals(z.except, req.except)),
		);
		if (!matched) {
			violations.push(`Missing or weakened ESLint import zone: ${req.name}`);
		}
	}

	return { id: "eslint-zones", ok: violations.length === 0, violations };
}

function matchesUnfreezePath(relPath, unfreezeEntries) {
	for (const entry of unfreezeEntries) {
		const clean = entry.replace(/\/+$/, "");
		if (relPath === clean || relPath.startsWith(`${clean}/`)) return true;
	}
	return false;
}

export function resolvePreSyncRef(root, explicitPreSync, manifest) {
	if (explicitPreSync) {
		const sha = resolveCommit(root, explicitPreSync);
		if (!sha) {
			throw new UsageOrManifestError(`--pre-sync ref does not resolve to a commit: ${explicitPreSync}`);
		}
		return sha;
	}
	// If HEAD is a merge commit, prefer HEAD^1
	if (resolveCommit(root, "HEAD^2")) {
		const p1 = resolveCommit(root, "HEAD^1");
		if (p1) return p1;
	}
	// Otherwise prefer manifest baselinePreSyncRef when present in this repository
	const baseline = resolveCommit(root, manifest.baselinePreSyncRef);
	if (baseline) return baseline;
	// Fallback: nearest merge commit's first parent (for isolated fixture repos)
	const lastMerge = runGit(root, ["rev-list", "--merges", "--max-count=1", "HEAD"]);
	if (lastMerge.ok && lastMerge.stdout.trim()) {
		const mergeParent1 = resolveCommit(root, `${lastMerge.stdout.trim()}^1`);
		if (mergeParent1) return mergeParent1;
	}
	return resolveCommit(root, "HEAD");
}

export function checkUnfreezeProvenance(root, baseRef, preSyncSha, manifest) {
	const violations = [];
	const baseSha = resolveCommit(root, baseRef);
	if (!baseSha) {
		violations.push(`Cannot verify unfreeze provenance: base ref ${baseRef} unresolved`);
		return { id: "unfreeze-provenance", ok: false, violations };
	}
	if (!preSyncSha) {
		violations.push("Cannot resolve pre-sync baseline commit for unfreeze provenance");
		return { id: "unfreeze-provenance", ok: false, violations };
	}

	// Collect all files differing from preSyncSha in committed history OR working tree, plus untracked files
	const changed = new Set();
	const diffRes = runGit(root, ["diff", "--name-only", preSyncSha]);
	if (!diffRes.ok) {
		violations.push(`git diff --name-only ${preSyncSha} failed: ${diffRes.stderr.trim()}`);
		return { id: "unfreeze-provenance", ok: false, violations };
	}
	for (const line of diffRes.stdout.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (trimmed && matchesUnfreezePath(trimmed, manifest.upstreamUnfreezePaths)) changed.add(trimmed);
	}
	const untrackedRes = runGit(root, ["ls-files", "--others", "--exclude-standard"]);
	if (untrackedRes.ok) {
		for (const line of untrackedRes.stdout.split(/\r?\n/)) {
			const trimmed = line.trim();
			if (trimmed && matchesUnfreezePath(trimmed, manifest.upstreamUnfreezePaths)) changed.add(trimmed);
		}
	}

	const retiredRe = new RegExp(manifest.retiredTokenPatterns.map((p) => `(?:${p})`).join("|"));
	for (const relPath of Array.from(changed).sort()) {
		const absPath = path.join(root, relPath);
		const upstreamBlob = runGit(root, ["show", `${baseSha}:${relPath}`], { encoding: "buffer" });
		const existsOnDisk = fs.existsSync(absPath);

		if (!existsOnDisk && !upstreamBlob.ok) continue;
		if (!upstreamBlob.ok) {
			violations.push(`Unfreeze-path file ${relPath} was added/modified locally and does not exist in ${baseRef}`);
			continue;
		}
		if (!existsOnDisk) {
			violations.push(`Unfreeze-path file ${relPath} was deleted locally but exists in ${baseRef}`);
			continue;
		}
		const diskBytes = fs.readFileSync(absPath);
		if (!Buffer.isBuffer(upstreamBlob.stdout) || !diskBytes.equals(upstreamBlob.stdout)) {
			violations.push(`Unfreeze-path file ${relPath} differs from upstream ${baseRef} blob (local mutation forbidden)`);
		}

		if (relPath === "package.json") {
			try {
				const pkg = JSON.parse(diskBytes.toString("utf8"));
				for (const field of ["dependencies", "devDependencies", "optionalDependencies", "scripts"]) {
					const obj = pkg?.[field];
					if (!obj || typeof obj !== "object") continue;
					for (const [k, v] of Object.entries(obj)) {
						const m = retiredRe.exec(`${k} ${String(v)}`);
						if (m) {
							violations.push(`package.json ${field}.${k} introduces retired-provider token ${JSON.stringify(m[0])}`);
						}
					}
				}
			} catch (err) {
				violations.push(`package.json is not valid JSON: ${err.message}`);
			}
		}
	}

	return { id: "unfreeze-provenance", ok: violations.length === 0, violations };
}

export function checkProtectedSeams(root, manifest) {
	const violations = [];
	for (const seam of manifest.protectedSeams) {
		const absPath = path.join(root, seam.file);
		if (!fs.existsSync(absPath)) {
			violations.push(`Protected seam ${seam.id}: missing file ${seam.file}`);
			continue;
		}
		const raw = fs.readFileSync(absPath, "utf8");
		const activeCode = stripJsTsComments(raw);
		for (const pattern of seam.requiredPatterns) {
			const re = new RegExp(pattern, "g");
			const matches = activeCode.match(re) ?? [];
			const requiredMin = seam.minCounts && typeof seam.minCounts[pattern] === "number" ? seam.minCounts[pattern] : 1;
			if (matches.length < requiredMin) {
				violations.push(
					`Protected seam ${seam.id} (${seam.file}): expected >=${requiredMin} active match(es) for /${pattern}/, found ${matches.length}`,
				);
			}
		}
	}
	return { id: "protected-seams", ok: violations.length === 0, violations };
}

export function checkAgentsAndGolden(root, manifest) {
	const violations = [];
	const agentsPath = path.join(root, "AGENTS.md");
	if (!fs.existsSync(agentsPath)) {
		violations.push("Missing AGENTS.md");
	} else {
		const content = fs.readFileSync(agentsPath, "utf8");
		for (const marker of manifest.frozenAgentsMarkers) {
			if (!content.includes(marker)) {
				violations.push(`AGENTS.md missing frozen marker: ${JSON.stringify(marker)}`);
			}
		}
	}

	const goldenRef = resolveCommit(root, manifest.goldenFixturesRef);
	if (!goldenRef) {
		violations.push(`goldenFixturesRef ${manifest.goldenFixturesRef} does not resolve to a commit`);
	} else {
		const diff = runGit(root, ["diff", "--name-only", goldenRef, "--", "tests/fixtures/golden-data"]);
		if (!diff.ok) {
			violations.push(`git diff on tests/fixtures/golden-data failed: ${diff.stderr.trim()}`);
		} else {
			for (const line of diff.stdout.split(/\r?\n/)) {
				const trimmed = line.trim();
				if (trimmed) violations.push(`Frozen golden fixture modified: ${trimmed}`);
			}
		}
		const untracked = runGit(root, ["ls-files", "--others", "--exclude-standard", "--", "tests/fixtures/golden-data"]);
		if (untracked.ok) {
			for (const line of untracked.stdout.split(/\r?\n/)) {
				const trimmed = line.trim();
				if (trimmed) violations.push(`Untracked file added under frozen golden fixtures: ${trimmed}`);
			}
		}
	}

	return { id: "agents-and-golden", ok: violations.length === 0, violations };
}

export function runGuardrail(opts) {
	const manifestPath = opts.manifest ?? path.join(opts.root, "scripts", "upstream-sync-manifest.json");
	const manifest = loadAndValidateManifest(manifestPath);
	const preSyncSha = resolvePreSyncRef(opts.root, opts.preSync, manifest);

	const checks = [
		checkAncestry(opts.root, opts.base),
		checkTombstones(opts.root, manifest),
		checkZeroResidue(opts.root, manifest),
		checkEslintZones(opts.root),
		checkUnfreezeProvenance(opts.root, opts.base, preSyncSha, manifest),
		checkProtectedSeams(opts.root, manifest),
		checkAgentsAndGolden(opts.root, manifest),
	];

	return {
		ok: checks.every((c) => c.ok),
		root: opts.root,
		base: opts.base,
		preSync: preSyncSha,
		checks,
	};
}

function main() {
	let opts;
	try {
		opts = parseArgs(process.argv.slice(2));
	} catch (err) {
		console.error(`verify-upstream-sync error: ${err.message}`);
		process.exit(2);
	}
	let result;
	try {
		result = runGuardrail(opts);
	} catch (err) {
		if (err instanceof UsageOrManifestError) {
			console.error(`verify-upstream-sync error: ${err.message}`);
			process.exit(2);
		}
		console.error(`verify-upstream-sync unexpected error: ${err instanceof Error ? err.stack : String(err)}`);
		process.exit(2);
	}

	if (opts.json) {
		console.log(JSON.stringify(result, null, 2));
	} else {
		for (const check of result.checks) {
			const status = check.ok ? "PASS" : "FAIL";
			console.log(`[${status}] ${check.id}${check.ok ? "" : ` (${check.violations.length} violation(s))`}`);
			for (const v of check.violations) {
				console.log(`  - ${v}`);
			}
		}
	}
	process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
	main();
}
