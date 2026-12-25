import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

const REPO_ROOT = process.cwd();
const SCRIPT_PATH = path.join(REPO_ROOT, "scripts", "verify-upstream-sync.mjs");
const REAL_MANIFEST_PATH = path.join(REPO_ROOT, "scripts", "upstream-sync-manifest.json");
const REAL_ESLINT_PATH = path.join(REPO_ROOT, "eslint.config.mjs");

interface CheckJson {
	id: string;
	ok: boolean;
	violations: string[];
}

interface GuardrailJson {
	ok: boolean;
	root: string;
	base: string;
	preSync: string;
	checks: CheckJson[];
}

function git(cwd: string, args: string[]): string {
	return execFileSync("git", args, {
		cwd,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
		env: {
			...process.env,
			GIT_AUTHOR_NAME: "Fixture",
			GIT_AUTHOR_EMAIL: "fixture@example.com",
			GIT_COMMITTER_NAME: "Fixture",
			GIT_COMMITTER_EMAIL: "fixture@example.com",
		},
	}).trim();
}

function writeFile(root: string, rel: string, content: string): void {
	const full = path.join(root, rel);
	fs.mkdirSync(path.dirname(full), { recursive: true });
	fs.writeFileSync(full, content, "utf8");
}

function runCli(args: string[]): { status: number | null; stdout: string; stderr: string; json?: GuardrailJson } {
	const res = spawnSync(process.execPath, [SCRIPT_PATH, ...args], {
		encoding: "utf8",
		env: process.env,
	});
	let json: GuardrailJson | undefined;
	if (args.includes("--json") && res.stdout.trim().startsWith("{")) {
		json = JSON.parse(res.stdout) as GuardrailJson;
	}
	return { status: res.status, stdout: res.stdout, stderr: res.stderr, json };
}

function checkById(json: GuardrailJson | undefined, id: string): CheckJson {
	assert.ok(json, "Expected JSON output from verify-upstream-sync.mjs");
	const found = json.checks.find((c) => c.id === id);
	assert.ok(found, `Missing check id ${id}`);
	return found;
}

function createFixtureRepo() {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-sync-guardrail-"));
	git(dir, ["init", "-b", "main"]);
	git(dir, ["config", "user.name", "Fixture"]);
	git(dir, ["config", "user.email", "fixture@example.com"]);

	const realManifest = JSON.parse(fs.readFileSync(REAL_MANIFEST_PATH, "utf8"));
	const realEslint = fs.readFileSync(REAL_ESLINT_PATH, "utf8");

	writeFile(dir, "package.json", JSON.stringify({ name: "fixture", version: "1.0.0", dependencies: {}, scripts: {} }, null, 2) + "\n");
	writeFile(dir, "eslint.config.mjs", realEslint);
	writeFile(
		dir,
		"AGENTS.md",
		[
			"<!-- BEGIN:nextjs-agent-rules -->",
			"<!-- END:nextjs-agent-rules -->",
			"# Session Start: Read HANDOFF.md First",
			"# No guessing",
			"# ADHD Learning Harness Architecture",
			"",
		].join("\n"),
	);
	writeFile(dir, "tests/fixtures/golden-data/sample.json", '{"golden":true}\n');
	writeFile(
		dir,
		"src/server/chat-handler.ts",
		[
			'import { evaluateAdhdPreDispatchTexts } from "./adhd-pre-dispatch.ts";',
			"export function handle(input: string) {",
			"  const a = evaluateAdhdPreDispatchTexts({ chatId: '1', record: null, text: input });",
			"  const b = evaluateAdhdPreDispatchTexts({ chatId: '1', record: null, text: input });",
			"  return [a, b];",
			"}",
			"",
		].join("\n"),
	);
	writeFile(
		dir,
		"app/api/chats/[id]/steer/route.ts",
		[
			'import { AdhdPreDispatchError, prepareAndSteerChat } from "@/src/server";',
			"export async function POST() {",
			"  try { return await prepareAndSteerChat('1', { text: 'hi' }); }",
			"  catch (err) { if (err instanceof AdhdPreDispatchError) return null; throw err; }",
			"}",
			"",
		].join("\n"),
	);
	writeFile(
		dir,
		"src/server/jobs.ts",
		[
			'import { evaluateAdhdPreDispatchTexts } from "./adhd-pre-dispatch.ts";',
			"export function steer() {",
			"  const initial = evaluateAdhdPreDispatchTexts({ chatId: '1' });",
			"  const final = evaluateAdhdPreDispatchTexts({ chatId: '1' });",
			"  return [initial, final];",
			"}",
			"",
		].join("\n"),
	);
	writeFile(
		dir,
		"src/server/pi/ui-stream.ts",
		[
			"export function filter(uniqued: any, supervisorGate: any) {",
			'  if (uniqued.type === "message_start") return supervisorGate.filterUpdateMessage(uniqued.message);',
			'  if (uniqued.type === "message_update") return supervisorGate.filterUpdateMessage(uniqued.message);',
			"}",
			"",
		].join("\n"),
	);
	writeFile(
		dir,
		"src/server/antigravity.ts",
		[
			'import { sameOriginRequestOrigin } from "./desktop-access.ts";',
			"export function check(req: Request) { return sameOriginRequestOrigin(req); }",
			"",
		].join("\n"),
	);
	writeFile(
		dir,
		"src/agent/models.ts",
		[
			'import { rejectAntigravityStream } from "./antigravity/provider.ts";',
			"export function resolve() { return { streamFn: rejectAntigravityStream }; }",
			"",
		].join("\n"),
	);
	writeFile(
		dir,
		"src/server/stores.ts",
		[
			"export function effectiveSettings() { return applySeededModelSlots({}, {}, []); }",
			"",
		].join("\n"),
	);
	writeFile(
		dir,
		"components/chat.tsx",
		[
			"export function Chat() {",
			"  const locked = isTranscriptVeilActive(null, 0);",
			'  return locked ? `<div data-testid="session-structure-synthesis-veil" /><SynthesisGate />` : null;',
			"}",
			"",
		].join("\n"),
	);

	git(dir, ["add", "."]);
	git(dir, ["commit", "-m", "chore: initial upstream base"]);
	const baseSha = git(dir, ["rev-parse", "HEAD"]);

	git(dir, ["checkout", "-b", "adhd-learning"]);
	writeFile(dir, "src/core/local.ts", "export const adhdLocal = true;\n");
	git(dir, ["add", "."]);
	git(dir, ["commit", "-m", "feat: local adhd commit"]);
	const preSyncSha = git(dir, ["rev-parse", "HEAD"]);

	// Advance main by one clean commit and merge --no-ff
	git(dir, ["checkout", "main"]);
	writeFile(dir, "components/upstream-feature.tsx", "export const upstreamFeature = true;\n");
	git(dir, ["add", "."]);
	git(dir, ["commit", "-m", "feat: upstream feature"]);

	git(dir, ["checkout", "adhd-learning"]);
	git(dir, ["merge", "--no-ff", "main", "-m", "chore(sync): merge main"]);

	const fixtureManifest = {
		...realManifest,
		baselinePreSyncRef: preSyncSha,
		goldenFixturesRef: preSyncSha,
	};
	writeFile(dir, "scripts/upstream-sync-manifest.json", JSON.stringify(fixtureManifest, null, 2) + "\n");
	git(dir, ["add", "scripts/upstream-sync-manifest.json"]);
	git(dir, ["commit", "-m", "chore(sync): add fixture manifest"]);

	return {
		dir,
		baseSha,
		preSyncSha,
		manifest: fixtureManifest,
		cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
	};
}

describe("Upstream Sync Guardrail Gate (REQ-005..REQ-010)", () => {
	it("passes with exit 0 on a clean synced fixture repo and allows verbatim upstream package.json updates", (t) => {
		const fx = createFixtureRepo();
		t.after(() => fx.cleanup());

		const clean = runCli(["--root", fx.dir, "--base", "main", "--json"]);
		assert.equal(clean.status, 0, clean.stderr || clean.stdout);
		assert.equal(clean.json?.ok, true);
		assert.equal(clean.json?.checks.length, 7);
		for (const check of clean.json!.checks) {
			assert.equal(check.ok, true, `Expected ${check.id} to pass`);
		}

		// Upstream legitimately updates package.json with a safe dependency and adhd-learning merges verbatim
		git(fx.dir, ["checkout", "main"]);
		writeFile(
			fx.dir,
			"package.json",
			JSON.stringify({ name: "fixture", version: "1.0.1", dependencies: { "safe-pkg": "^1.0.0" }, scripts: {} }, null, 2) + "\n",
		);
		git(fx.dir, ["add", "package.json"]);
		git(fx.dir, ["commit", "-m", "chore: upstream dep bump"]);
		git(fx.dir, ["checkout", "adhd-learning"]);
		git(fx.dir, ["merge", "--no-ff", "main", "-m", "chore(sync): merge upstream dep bump"]);

		const afterUpstreamUnfreeze = runCli(["--root", fx.dir, "--base", "main", "--json"]);
		assert.equal(afterUpstreamUnfreeze.status, 0, afterUpstreamUnfreeze.stderr || afterUpstreamUnfreeze.stdout);
		assert.equal(checkById(afterUpstreamUnfreeze.json, "unfreeze-provenance").ok, true);
	});

	it("fails 'ancestry' when --base has unmerged commits", (t) => {
		const fx = createFixtureRepo();
		t.after(() => fx.cleanup());

		git(fx.dir, ["checkout", "main"]);
		writeFile(fx.dir, "components/unmerged.tsx", "export const unmerged = 1;\n");
		git(fx.dir, ["add", "components/unmerged.tsx"]);
		git(fx.dir, ["commit", "-m", "feat: unmerged upstream commit"]);
		git(fx.dir, ["checkout", "adhd-learning"]);

		const res = runCli(["--root", fx.dir, "--base", "main", "--json"]);
		assert.equal(res.status, 1);
		assert.equal(checkById(res.json, "ancestry").ok, false);
	});

	it("fails 'tombstones' on BOTH untracked disk resurrection and committed HEAD resurrection", (t) => {
		const fx = createFixtureRepo();
		t.after(() => fx.cleanup());

		// Untracked empty file at tombstoned path
		writeFile(fx.dir, "src/server/claude-code.ts", "");
		const untrackedRes = runCli(["--root", fx.dir, "--base", "main", "--json"]);
		assert.equal(untrackedRes.status, 1);
		const untrackedCheck = checkById(untrackedRes.json, "tombstones");
		assert.equal(untrackedCheck.ok, false);
		assert.ok(untrackedCheck.violations.some((v) => v.includes("working-tree") && v.includes("src/server/claude-code.ts")));

		// Commit tombstoned file then delete from working tree (still in git HEAD)
		git(fx.dir, ["add", "src/server/claude-code.ts"]);
		git(fx.dir, ["commit", "-m", "test: resurrect tombstone"]);
		fs.unlinkSync(path.join(fx.dir, "src/server/claude-code.ts"));
		const headRes = runCli(["--root", fx.dir, "--base", "main", "--json"]);
		assert.equal(headRes.status, 1);
		const headCheck = checkById(headRes.json, "tombstones");
		assert.equal(headCheck.ok, false);
		assert.ok(headCheck.violations.some((v) => v.includes("git-HEAD") && v.includes("src/server/claude-code.ts")));
	});

	it("fails 'zero-residue' when a retired provider token appears under src/app/components/electron", (t) => {
		const fx = createFixtureRepo();
		t.after(() => fx.cleanup());

		fs.appendFileSync(path.join(fx.dir, "src/server/stores.ts"), "\n// probe: claude-code\n", "utf8");
		const res = runCli(["--root", fx.dir, "--base", "main", "--json"]);
		assert.equal(res.status, 1);
		const check = checkById(res.json, "zero-residue");
		assert.equal(check.ok, false);
		assert.ok(check.violations.some((v) => v.includes("src/server/stores.ts") && v.includes("claude-code")));
	});

	it("fails 'eslint-zones' when any of the 4 import zones is removed, weakened, or downgraded to warn", (t) => {
		const fx = createFixtureRepo();
		t.after(() => fx.cleanup());

		const original = fs.readFileSync(path.join(fx.dir, "eslint.config.mjs"), "utf8");

		// Remove ./src/core zone
		const withoutCore = original.replace(/\{\s*target:\s*"\.\/src\/core"[\s\S]*?\},\s*/, "");
		assert.notEqual(withoutCore, original);
		fs.writeFileSync(path.join(fx.dir, "eslint.config.mjs"), withoutCore, "utf8");
		const missingRes = runCli(["--root", fx.dir, "--base", "main", "--json"]);
		assert.equal(missingRes.status, 1);
		assert.equal(checkById(missingRes.json, "eslint-zones").ok, false);

		// Downgrade severity from "error" to "warn"
		const warnOnly = original.replace('"import/no-restricted-paths": [\n\t\t\t\t"error",', '"import/no-restricted-paths": [\n\t\t\t\t"warn",');
		assert.notEqual(warnOnly, original);
		fs.writeFileSync(path.join(fx.dir, "eslint.config.mjs"), warnOnly, "utf8");
		const warnRes = runCli(["--root", fx.dir, "--base", "main", "--json"]);
		assert.equal(warnRes.status, 1);
		assert.equal(checkById(warnRes.json, "eslint-zones").ok, false);
	});

	it("fails 'unfreeze-provenance' on local non-upstream package.json mutation or retired dep in package.json", (t) => {
		const fx = createFixtureRepo();
		t.after(() => fx.cleanup());

		// Local non-upstream mutation to package.json
		writeFile(
			fx.dir,
			"package.json",
			JSON.stringify({ name: "fixture", version: "1.0.0", dependencies: { "local-sneak": "1.0.0" }, scripts: {} }, null, 2) + "\n",
		);
		const localMut = runCli(["--root", fx.dir, "--base", "main", "--json"]);
		assert.equal(localMut.status, 1);
		assert.equal(checkById(localMut.json, "unfreeze-provenance").ok, false);

		// Revert local mutation, then test upstream introducing a retired-provider dependency
		git(fx.dir, ["checkout", "--", "package.json"]);
		git(fx.dir, ["checkout", "main"]);
		writeFile(
			fx.dir,
			"package.json",
			JSON.stringify({ name: "fixture", version: "1.0.2", dependencies: { "claude-code-sdk": "^1.0.0" }, scripts: {} }, null, 2) + "\n",
		);
		git(fx.dir, ["add", "package.json"]);
		git(fx.dir, ["commit", "-m", "chore: upstream retired dep"]);
		git(fx.dir, ["checkout", "adhd-learning"]);
		git(fx.dir, ["merge", "--no-ff", "main", "-m", "chore(sync): merge upstream retired dep"]);

		const retiredDep = runCli(["--root", fx.dir, "--base", "main", "--json"]);
		assert.equal(retiredDep.status, 1);
		const check = checkById(retiredDep.json, "unfreeze-provenance");
		assert.equal(check.ok, false);
		assert.ok(check.violations.some((v) => v.includes("retired-provider token")));
	});

	it("fails 'protected-seams' when evaluateAdhdPreDispatchTexts calls are commented out", (t) => {
		const fx = createFixtureRepo();
		t.after(() => fx.cleanup());

		writeFile(
			fx.dir,
			"src/server/chat-handler.ts",
			[
				'import { evaluateAdhdPreDispatchTexts } from "./adhd-pre-dispatch.ts";',
				"export function handle(input: string) {",
				"  // const a = evaluateAdhdPreDispatchTexts({ chatId: '1', record: null, text: input });",
				"  /* const b = evaluateAdhdPreDispatchTexts({ chatId: '1', record: null, text: input }); */",
				"  return [null, null];",
				"}",
				"",
			].join("\n"),
		);
		const res = runCli(["--root", fx.dir, "--base", "main", "--json"]);
		assert.equal(res.status, 1);
		const check = checkById(res.json, "protected-seams");
		assert.equal(check.ok, false);
		assert.ok(check.violations.some((v) => v.includes("adhd-pre-dispatch-chat-handler")));
	});

	it("fails 'agents-and-golden' when AGENTS.md frozen marker is removed or golden fixture is mutated", (t) => {
		const fx = createFixtureRepo();
		t.after(() => fx.cleanup());

		// Remove # No guessing from AGENTS.md
		const agents = fs.readFileSync(path.join(fx.dir, "AGENTS.md"), "utf8");
		fs.writeFileSync(path.join(fx.dir, "AGENTS.md"), agents.replace("# No guessing\n", ""), "utf8");
		const agentsRes = runCli(["--root", fx.dir, "--base", "main", "--json"]);
		assert.equal(agentsRes.status, 1);
		assert.equal(checkById(agentsRes.json, "agents-and-golden").ok, false);

		// Restore AGENTS.md, mutate golden fixture
		fs.writeFileSync(path.join(fx.dir, "AGENTS.md"), agents, "utf8");
		writeFile(fx.dir, "tests/fixtures/golden-data/sample.json", '{"golden":false}\n');
		const goldenRes = runCli(["--root", fx.dir, "--base", "main", "--json"]);
		assert.equal(goldenRes.status, 1);
		const goldenCheck = checkById(goldenRes.json, "agents-and-golden");
		assert.equal(goldenCheck.ok, false);
		assert.ok(goldenCheck.violations.some((v) => v.includes("tests/fixtures/golden-data/sample.json")));
	});

	it("exits 2 on malformed manifest, monotonicity floor violations, or invalid CLI flags", (t) => {
		const fx = createFixtureRepo();
		t.after(() => fx.cleanup());

		// Empty --base
		assert.equal(runCli(["--root", fx.dir, "--base", ""]).status, 2);

		// Corrupt JSON manifest
		writeFile(fx.dir, "scripts/upstream-sync-manifest.json", "{ not-json");
		assert.equal(runCli(["--root", fx.dir, "--base", "main"]).status, 2);

		// Fewer than 103 tombstones
		const tooFewTombstones = { ...fx.manifest, retiredPathTombstones: fx.manifest.retiredPathTombstones.slice(0, 102) };
		writeFile(fx.dir, "scripts/upstream-sync-manifest.json", JSON.stringify(tooFewTombstones));
		assert.equal(runCli(["--root", fx.dir, "--base", "main"]).status, 2);

		// Missing a baseline retired token
		const droppedToken = {
			...fx.manifest,
			retiredTokenPatterns: fx.manifest.retiredTokenPatterns.filter((p: string) => p !== "GROQ_API_KEY"),
		};
		writeFile(fx.dir, "scripts/upstream-sync-manifest.json", JSON.stringify(droppedToken));
		assert.equal(runCli(["--root", fx.dir, "--base", "main"]).status, 2);
	});
});
