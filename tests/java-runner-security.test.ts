import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import { describe, it } from "node:test";
import { POST as verifyJavaPost } from "../app/api/verify/java/route.ts";
import { decodeBoundedUtf8, runJavaVerification } from "../src/server/java-runner.ts";

function reqJson(body: unknown): Request {
	return new Request("http://test/api/verify/java", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

describe("T11 — Hardened Allowlisted Java/DSA Runner Security & Real OpenJDK Verification (REQ-020, REQ-021, BF-01)", () => {
	it("Fixture 1: rejects path-traversal className, disallowed javapFlags, and arbitrary program field with 400 pre-spawn", async () => {
		const traversalRes = await verifyJavaPost(
			reqJson({
				attemptId: "att_traversal",
				action: "compile_and_run",
				className: "../Evil",
				learnerSource: "public class Evil { public static void main(String[] a) {} }",
			}),
		);
		assert.equal(traversalRes.status, 400);

		const badFlagRes = await verifyJavaPost(
			reqJson({
				attemptId: "att_badflag",
				action: "javap_inspect",
				className: "Sample",
				learnerSource: "public class Sample {}",
				javapFlags: ["-J-Xmx8g"],
			}),
		);
		assert.equal(badFlagRes.status, 400);

		const arbitraryProgramRes = await verifyJavaPost(
			reqJson({
				attemptId: "att_program",
				action: "compile_and_run",
				className: "Sample",
				program: "/bin/sh",
				learnerSource: "public class Sample {}",
			}),
		);
		assert.equal(arbitraryProgramRes.status, 400);
	});

	it("Fixture 2: secret env-leak blocked — dummy ANTHROPIC_API_KEY sentinel prints null, never leaks (BF-01)", async () => {
		const sentinel = "sk-test-secret-sentinel-t11-never-leak";
		const prev = process.env.ANTHROPIC_API_KEY;
		process.env.ANTHROPIC_API_KEY = sentinel;
		try {
			const res = await verifyJavaPost(
				reqJson({
					attemptId: "att_env_leak",
					action: "compile_and_run",
					className: "EnvProbe",
					learnerSource: [
						"public class EnvProbe {",
						"  public static void main(String[] args) {",
						'    System.out.println(System.getenv("ANTHROPIC_API_KEY"));',
						"  }",
						"}",
					].join("\n"),
				}),
			);
			assert.equal(res.status, 200);
			const result = (await res.json()) as {
				status: string;
				stdout: string;
				stderr: string;
				exitCode: number | null;
			};
			assert.equal(result.status, "passed", `Expected passed, stderr=${result.stderr}`);
			assert.equal(result.exitCode, 0);
			assert.equal(result.stdout.trim(), "null");
			assert.equal(result.stdout.includes(sentinel), false, "Sentinel secret MUST NEVER leak into child stdout");
		} finally {
			if (prev === undefined) delete process.env.ANTHROPIC_API_KEY;
			else process.env.ANTHROPIC_API_KEY = prev;
		}
	});

	it("Fixture 3: runaway Java infinite loop killed within <=2500ms with status=timeout, zero surviving children, and workspace deleted", async () => {
		let capturedWorkspace = "";
		const marker = `RunawayLoop${Date.now()}`;
		const startedAt = Date.now();
		const result = await runJavaVerification(
			{
				attemptId: "att_timeout",
				action: "compile_and_run",
				className: marker,
				timeoutMs: 1500,
				learnerSource: [
					`public class ${marker} {`,
					"  public static void main(String[] args) {",
					"    while (true) {}",
					"  }",
					"}",
				].join("\n"),
			},
			{
				onWorkspaceCreated: (dir) => {
					capturedWorkspace = dir;
				},
			},
		);
		const elapsed = Date.now() - startedAt;

		assert.equal(result.status, "timeout");
		assert.ok(elapsed <= 2500, `Expected termination within <=2500ms for timeoutMs=1500 (elapsed=${elapsed}ms)`);
		assert.ok(capturedWorkspace.length > 0);
		assert.equal(fs.existsSync(capturedWorkspace), false, "Disposable mkdtemp workspace MUST be removed in finally");

		// Confirm zero surviving child processes matching our marker class name
		const psOut = execFileSync("ps", ["-ef"], { encoding: "utf-8" });
		assert.equal(
			psOut.includes(marker),
			false,
			`Surviving child process detected for ${marker}!`,
		);
	});

	it("Fixture 4: real javap -c -p bytecode inspection returns passed with invokestatic & invokevirtual", async () => {
		const result = await runJavaVerification({
			attemptId: "att_javap",
			action: "javap_inspect",
			className: "DispatchDemo",
			javapFlags: ["-c", "-p"],
			learnerSource: [
				"public class DispatchDemo {",
				"  private static void staticPing() {}",
				"  private void instancePing() {}",
				"  public void run() {",
				"    staticPing();",
				"    this.instancePing();",
				"    String s = String.valueOf(42);",
				"    s.length();",
				"  }",
				"}",
			].join("\n"),
		});
		assert.equal(result.status, "passed", `Expected passed, stderr=${result.stderr}`);
		assert.equal(result.exitCode, 0);
		assert.match(result.stdout, /invokestatic/);
		assert.match(result.stdout, /invokevirtual/);
	});

	it("Fixture 5: isolation tier honesty — reports bwrap_net_fs/unshare_net when active OR process_hardened_only + non-empty isolationNotice when degraded", async () => {
		const autoRes = await runJavaVerification({
			attemptId: "att_iso_auto",
			action: "compile_and_run",
			className: "IsoAuto",
			learnerSource: 'public class IsoAuto { public static void main(String[] a) { System.out.println("ok"); } }',
		});
		assert.equal(autoRes.status, "passed");
		if (autoRes.isolationTier === "process_hardened_only") {
			assert.ok(
				autoRes.isolationNotice && autoRes.isolationNotice.trim().length > 0,
				"Degraded tier MUST include non-empty isolationNotice",
			);
		} else {
			assert.ok(
				autoRes.isolationTier === "bwrap_net_fs" || autoRes.isolationTier === "unshare_net",
			);
		}

		// Force degraded mode (simulating AppArmor/missing bwrap & unshare)
		const degradedRes = await runJavaVerification(
			{
				attemptId: "att_iso_degraded",
				action: "compile_and_run",
				className: "IsoDegraded",
				learnerSource: 'public class IsoDegraded { public static void main(String[] a) { System.out.println("ok"); } }',
			},
			{ bwrapBin: null, unshareBin: null },
		);
		assert.equal(degradedRes.status, "passed");
		assert.equal(degradedRes.isolationTier, "process_hardened_only");
		assert.ok(
			degradedRes.isolationNotice && degradedRes.isolationNotice.trim().length > 0,
			"Degraded isolation MUST disclose non-empty isolationNotice",
		);
	});

	it("Fixture 6: missing JDK graceful block — empty PATH/JAVA_HOME returns status=blocked_env naming javac without throwing", async () => {
		const res = await runJavaVerification(
			{
				attemptId: "att_no_jdk",
				action: "compile_and_run",
				className: "NoJdk",
				learnerSource: "public class NoJdk { public static void main(String[] a) {} }",
			},
			{ pathEnv: "", javaHome: "" },
		);
		assert.equal(res.status, "blocked_env");
		assert.match(res.stderr, /javac/);
	});

	it("P0/P1/P2 regressions: bwrap denies reading host package.json, UTF-8 64 KiB boundary emits zero U+FFFD, and colliding harness className returns 400", async () => {
		// 1. P0 Host FS isolation under bwrap_net_fs: reading repo package.json MUST fail
		const fsProbeRes = await runJavaVerification({
			attemptId: "att_fs_isolation",
			action: "compile_and_run",
			className: "FsProbe",
			learnerSource: [
				"import java.nio.file.*;",
				"public class FsProbe {",
				"  public static void main(String[] args) throws Exception {",
				'    System.out.println(Files.readString(Path.of("/home/jee/Projects/learnharness/package.json")));',
				"  }",
				"}",
			].join("\n"),
		});
		if (fsProbeRes.isolationTier === "bwrap_net_fs") {
			assert.equal(
				fsProbeRes.status,
				"runtime_error",
				`bwrap_net_fs must block reading host repo files; got status=${fsProbeRes.status} stdout=${fsProbeRes.stdout.slice(0, 80)}`,
			);
			assert.equal(fsProbeRes.stdout.includes("learnharness"), false);
		}

		// 2. P1 UTF-8 boundary truncation (both MID_PIPE and EXACT_STRADDLE emit zero U+FFFD)
		const euro = Buffer.from("€", "utf-8"); // 3 bytes: E2 82 AC
		const midPipeChunk = Buffer.concat([Buffer.alloc(65534, 0x61), euro.subarray(0, 2)]);
		const midDecoded = decodeBoundedUtf8([midPipeChunk], 65536, true);
		assert.equal(midDecoded.truncated, true);
		assert.equal(midDecoded.text.includes("\uFFFD"), false, "MID_PIPE must not emit U+FFFD");
		assert.equal(Buffer.byteLength(midDecoded.text, "utf-8"), 65534);

		const exactStraddle = Buffer.concat([
			Buffer.alloc(65533, 0x61),
			euro, // ends at exact byte 65536
			Buffer.from("ZZZZ", "utf-8"),
		]);
		const exactDecoded = decodeBoundedUtf8([exactStraddle], 65536, true);
		assert.equal(exactDecoded.truncated, true);
		assert.equal(exactDecoded.text.includes("\uFFFD"), false, "EXACT_STRADDLE must not emit U+FFFD");
		assert.ok(exactDecoded.text.endsWith("€"));
		assert.equal(Buffer.byteLength(exactDecoded.text, "utf-8"), 65536);

		// 3. P2 harnessSource className collision rejected with 400 pre-spawn
		const collideRes = await verifyJavaPost(
			reqJson({
				attemptId: "att_harness_collide",
				action: "junit_or_assert",
				className: "Demo",
				learnerSource: "public class Demo { static int x() { return 1; } }",
				harnessSource: "public class Demo { public static void main(String[] a) { System.out.println(42); } }",
			}),
		);
		assert.equal(collideRes.status, 400);
	});
});
