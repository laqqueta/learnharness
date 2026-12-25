/**
 * Hardened Allowlisted Java/DSA Grounded Verification Runner
 * (`javac` / `javap` / `java`, REQ-020, REQ-021, BF-01, ADR-003).
 *
 * Security invariants:
 * 1. Strictly allowlisted toolchain (`javac`, `javap`, `java`) resolved from PATH/JAVA_HOME;
 *    never accepts arbitrary executable paths or disallowed flags.
 * 2. Scrubbed minimal `env` (`PATH`, `JAVA_HOME`, `LANG=C.UTF-8`, `LC_ALL=C.UTF-8`, `TMPDIR`);
 *    ZERO inherited parent process.env secrets (fixes BF-01).
 * 3. Disposable `0700` `mkdtemp` workspace always deleted in `finally`.
 * 4. JVM bounds (`-Xmx256m`, `-XX:ActiveProcessorCount=2`, `-Djava.io.tmpdir=<workspace>`),
 *    wall-clock hard timeout (`<= 15s`) with POSIX `-pgid` `SIGKILL`, and `64 KiB` UTF-8-safe cap.
 * 5. Automatic Linux isolation (`bwrap --unshare-net --die-with-parent` -> `unshare --net` ->
 *    `process_hardened_only` with mandatory non-empty `isolationNotice`).
 */

import { spawn, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
	extractHarnessClassName,
	JAVA_OUTPUT_MAX_BYTES,
	JAVA_TIMEOUT_DEFAULT_MS,
	JAVA_TIMEOUT_MAX_MS,
	JAVA_TIMEOUT_MIN_MS,
	validateJavaVerificationRequest,
	type JavaIsolationTier,
	type JavaJavapFlag,
	type JavaVerificationRequest,
	type JavaVerificationResult,
} from "../core/anti-crutch.ts";

export const DEGRADED_ISOLATION_NOTICE =
	"Degraded isolation (process_hardened_only): Linux user-namespace sandbox (bwrap/unshare) is unavailable on this host; running with scrubbed env, 0700 disposable workspace, -Xmx256m, and hard process-group timeout.";

export interface JavaRunnerOptions {
	/** Override PATH used to resolve javac/javap/java (for deterministic missing-JDK tests). */
	pathEnv?: string;
	/** Override JAVA_HOME used to resolve javac/javap/java. */
	javaHome?: string;
	/** Override sandbox binary paths or force degraded tier for deterministic isolation tests. */
	bwrapBin?: string | null;
	unshareBin?: string | null;
	/** Optional hook to observe workspace path in tests (still cleaned in finally). */
	onWorkspaceCreated?: (workspaceDir: string) => void;
}

interface ResolvedToolchain {
	javac: string | null;
	javap: string | null;
	java: string | null;
	binDir: string | null;
	javaHome: string | null;
}

interface CommandExecutionResult {
	exitCode: number | null;
	stdout: string;
	stderr: string;
	truncated: boolean;
	timedOut: boolean;
}

function isExecutableFile(filePath: string): boolean {
	try {
		fs.accessSync(filePath, fs.constants.X_OK);
		return fs.statSync(filePath).isFile();
	} catch {
		return false;
	}
}

function safeRealpath(p: string | null): string | null {
	if (!p) return null;
	try {
		return fs.realpathSync(p);
	} catch {
		return p;
	}
}

function findBinaryInDirs(binaryName: "javac" | "javap" | "java", dirs: readonly string[]): string | null {
	for (const dir of dirs) {
		if (!dir) continue;
		const candidate = path.join(dir, binaryName);
		if (isExecutableFile(candidate)) return safeRealpath(candidate);
	}
	return null;
}

export function resolveJavaToolchain(options: JavaRunnerOptions = {}): ResolvedToolchain {
	const rawJavaHome = options.javaHome !== undefined ? options.javaHome : process.env.JAVA_HOME ?? "";
	const rawPath = options.pathEnv !== undefined ? options.pathEnv : process.env.PATH ?? "";

	const searchDirs: string[] = [];
	if (rawJavaHome.trim().length > 0) {
		searchDirs.push(path.join(rawJavaHome.trim(), "bin"));
	}
	for (const entry of rawPath.split(path.delimiter)) {
		const clean = entry.trim();
		if (clean.length > 0 && !searchDirs.includes(clean)) {
			searchDirs.push(clean);
		}
	}

	const javac = findBinaryInDirs("javac", searchDirs);
	const javap = findBinaryInDirs("javap", searchDirs);
	const java = findBinaryInDirs("java", searchDirs);
	const binDir = javac ? path.dirname(javac) : java ? path.dirname(java) : null;
	const inferredJavaHome =
		binDir && path.basename(binDir) === "bin"
			? path.dirname(binDir)
			: rawJavaHome.trim().length > 0
				? safeRealpath(rawJavaHome.trim())
				: null;

	return { javac, javap, java, binDir, javaHome: inferredJavaHome };
}

/**
 * Construct a strictly scrubbed minimal environment with ZERO inherited parent env vars.
 */
export function buildScrubbedJavaEnv(
	workspaceDir: string,
	toolchain: ResolvedToolchain,
): Record<string, string> {
	const pathEntries = [toolchain.binDir, "/usr/bin", "/bin"].filter(
		(entry): entry is string => typeof entry === "string" && entry.length > 0,
	);
	const uniquePath = Array.from(new Set(pathEntries)).join(path.delimiter);
	const env: Record<string, string> = {
		PATH: uniquePath,
		LANG: "C.UTF-8",
		LC_ALL: "C.UTF-8",
		TMPDIR: workspaceDir,
	};
	if (toolchain.javaHome) {
		env.JAVA_HOME = toolchain.javaHome;
	}
	return env;
}

export interface DetectedIsolation {
	tier: JavaIsolationTier;
	bwrapPath?: string;
	unsharePath?: string;
	notice?: string;
}

const BWRAP_MINIMAL_RO_BINDS = [
	"/usr",
	"/lib",
	"/lib64",
	"/lib32",
	"/bin",
	"/sbin",
	"/etc/alternatives",
	"/etc/ld.so.cache",
	"/etc/ld.so.conf",
	"/etc/ld.so.conf.d",
	"/etc/ssl",
	"/etc/ca-certificates",
	"/etc/localtime",
	"/etc/nsswitch.conf",
] as const;

function buildMinimalBwrapBinds(extraRoDirs: readonly (string | null | undefined)[] = []): string[] {
	const args: string[] = [];
	const seen = new Set<string>();
	const addRoBind = (target: string) => {
		const resolved = safeRealpath(target);
		if (!resolved || seen.has(resolved)) return;
		if (!fs.existsSync(/*turbopackIgnore: true*/ resolved)) return;
		// Bind both the symlink path (if distinct) and realpath for system dirs;
		// for user-installed JDKs under /home or /opt, bind ONLY the exact JDK directory
		// (NEVER $HOME, repo root, .env, or data/).
		seen.add(resolved);
		args.push("--ro-bind", resolved, resolved);
		if (target !== resolved && !seen.has(target) && fs.existsSync(target)) {
			// Preserve system /bin -> /usr/bin symlinks when needed
			try {
				if (fs.lstatSync(target).isSymbolicLink()) {
					const linkTarget = fs.readlinkSync(target);
					seen.add(target);
					args.push("--symlink", linkTarget, target);
				}
			} catch {
				// Ignore unreadable symlink metadata.
			}
		}
	};

	for (const dir of BWRAP_MINIMAL_RO_BINDS) {
		addRoBind(dir);
	}
	const forbiddenRoots = new Set<string>(
		[safeRealpath("/"), safeRealpath(os.homedir()), safeRealpath(process.cwd())].filter(
			(v): v is string => typeof v === "string" && v.length > 0,
		),
	);
	for (const extra of extraRoDirs) {
		if (!extra) continue;
		const resolved = safeRealpath(extra);
		if (!resolved || seen.has(resolved) || !fs.existsSync(/*turbopackIgnore: true*/ resolved)) continue;
		// Never bind-mount /, $HOME, process.cwd(), or any ancestor of process.cwd().
		const cwdReal = safeRealpath(process.cwd());
		const isAncestorOfCwd =
			cwdReal !== null && (cwdReal === resolved || cwdReal.startsWith(resolved + path.sep));
		if (forbiddenRoots.has(resolved) || isAncestorOfCwd) continue;
		seen.add(resolved);
		args.push("--ro-bind", resolved, resolved);
	}
	return args;
}

const DEFAULT_PROBE_ENV: Readonly<Record<string, string>> = {
	PATH: "/usr/bin:/bin",
	LANG: "C.UTF-8",
};

interface IsolationCacheGlobal {
	__lhJavaIsolationCache?: {
		defaultResult: DetectedIsolation | null;
		probeRuns: number;
	};
}

function isolationCacheState(): { defaultResult: DetectedIsolation | null; probeRuns: number } {
	const g = globalThis as typeof globalThis & IsolationCacheGlobal;
	g.__lhJavaIsolationCache ??= { defaultResult: null, probeRuns: 0 };
	return g.__lhJavaIsolationCache;
}

export function getLinuxIsolationProbeStats(): { defaultCached: boolean; probeRuns: number } {
	const state = isolationCacheState();
	return { defaultCached: state.defaultResult !== null, probeRuns: state.probeRuns };
}

export function resetLinuxIsolationCache(): void {
	const state = isolationCacheState();
	state.defaultResult = null;
	state.probeRuns = 0;
}

export function detectLinuxIsolation(
	options: JavaRunnerOptions = {},
	probeEnv?: Record<string, string>,
): DetectedIsolation {
	const isDefaultProbe =
		options.bwrapBin === undefined &&
		options.unshareBin === undefined &&
		probeEnv === undefined;
	const cache = isolationCacheState();
	if (isDefaultProbe && cache.defaultResult !== null) {
		return { ...cache.defaultResult };
	}

	cache.probeRuns += 1;
	const effectiveProbeEnv = probeEnv ?? DEFAULT_PROBE_ENV;
	let detected: DetectedIsolation;

	if (process.platform !== "linux") {
		detected = { tier: "process_hardened_only", notice: DEGRADED_ISOLATION_NOTICE };
	} else {
		const bwrapCandidate = options.bwrapBin === undefined ? "/usr/bin/bwrap" : options.bwrapBin;
		let matched: DetectedIsolation | null = null;
		if (bwrapCandidate && isExecutableFile(bwrapCandidate)) {
			const probe = spawnSync(
				bwrapCandidate,
				[
					"--unshare-net",
					"--die-with-parent",
					...buildMinimalBwrapBinds(),
					"--dev",
					"/dev",
					"--proc",
					"/proc",
					"--tmpfs",
					"/tmp",
					"--",
					"/usr/bin/true",
				],
				{ env: effectiveProbeEnv as unknown as NodeJS.ProcessEnv, timeout: 2_000, stdio: "ignore" },
			);
			if (probe.status === 0) {
				matched = { tier: "bwrap_net_fs", bwrapPath: bwrapCandidate };
			}
		}

		if (!matched) {
			const unshareCandidate = options.unshareBin === undefined ? "/usr/bin/unshare" : options.unshareBin;
			if (unshareCandidate && isExecutableFile(unshareCandidate)) {
				const probe = spawnSync(
					unshareCandidate,
					["--user", "--net", "--map-root-user", "/bin/true"],
					{ env: effectiveProbeEnv as unknown as NodeJS.ProcessEnv, timeout: 2_000, stdio: "ignore" },
				);
				if (probe.status === 0) {
					matched = { tier: "unshare_net", unsharePath: unshareCandidate };
				}
			}
		}

		detected = matched ?? { tier: "process_hardened_only", notice: DEGRADED_ISOLATION_NOTICE };
	}

	if (isDefaultProbe) {
		cache.defaultResult = { ...detected };
	}
	return { ...detected };
}

function wrapWithIsolation(
	isolation: DetectedIsolation,
	workspaceDir: string,
	toolchain: ResolvedToolchain,
	binary: string,
	args: readonly string[],
): { command: string; args: string[] } {
	if (isolation.tier === "bwrap_net_fs" && isolation.bwrapPath) {
		return {
			command: isolation.bwrapPath,
			args: [
				"--unshare-net",
				"--die-with-parent",
				...buildMinimalBwrapBinds([toolchain.javaHome, toolchain.binDir]),
				"--dev",
				"/dev",
				"--proc",
				"/proc",
				"--tmpfs",
				"/tmp",
				"--bind",
				workspaceDir,
				workspaceDir,
				"--chdir",
				workspaceDir,
				"--",
				binary,
				...args,
			],
		};
	}

	if (isolation.tier === "unshare_net" && isolation.unsharePath) {
		return {
			command: isolation.unsharePath,
			args: ["--user", "--net", "--map-root-user", "--", binary, ...args],
		};
	}

	return { command: binary, args: [...args] };
}

export function decodeBoundedUtf8(
	chunks: readonly Buffer[],
	maxBytes: number,
	overflow = false,
): { text: string; truncated: boolean } {
	const combined = Buffer.concat(chunks);
	const truncated = overflow || combined.length > maxBytes;
	if (!truncated) {
		return { text: combined.toString("utf-8"), truncated: false };
	}

	const limit = Math.min(combined.length, maxBytes);
	if (limit <= 0) {
		return { text: "", truncated: true };
	}

	// Step back across at most 3 trailing continuation bytes (10xxxxxx) to locate
	// the lead byte of the final UTF-8 code point at `limit`.
	let leadIdx = limit - 1;
	let contCount = 0;
	while (leadIdx > 0 && contCount < 3 && (combined[leadIdx]! & 0xc0) === 0x80) {
		leadIdx -= 1;
		contCount += 1;
	}

	const lead = combined[leadIdx]!;
	let expectedLen = 0;
	if ((lead & 0x80) === 0x00) expectedLen = 1;
	else if ((lead & 0xe0) === 0xc0) expectedLen = 2;
	else if ((lead & 0xf0) === 0xe0) expectedLen = 3;
	else if ((lead & 0xf8) === 0xf0) expectedLen = 4;

	// If the trailing sequence is invalid or incomplete at `limit`, drop it cleanly
	// so decoded text NEVER contains a U+FFFD replacement character at the boundary.
	const safeEnd = expectedLen > 0 && leadIdx + expectedLen === limit ? limit : leadIdx;
	return { text: combined.subarray(0, Math.max(0, safeEnd)).toString("utf-8"), truncated: true };
}

function killProcessGroup(pid: number | undefined, child: ReturnType<typeof spawn>): void {
	if (typeof pid === "number" && pid > 0 && process.platform !== "win32") {
		try {
			process.kill(-pid, "SIGKILL");
			return;
		} catch {
			// Fall back to direct child kill if group already exited.
		}
	}
	try {
		child.kill("SIGKILL");
	} catch {
		// Process already terminated.
	}
}

async function runBoundedProcess(
	command: string,
	args: readonly string[],
	options: {
		cwd: string;
		env: Record<string, string>;
		timeoutMs: number;
		maxOutputBytes: number;
	},
): Promise<CommandExecutionResult> {
	return new Promise<CommandExecutionResult>((resolve) => {
		const child = spawn(command, [...args], {
			cwd: options.cwd,
			env: options.env as unknown as NodeJS.ProcessEnv,
			detached: process.platform !== "win32",
			stdio: ["ignore", "pipe", "pipe"],
		});

		const stdoutChunks: Buffer[] = [];
		const stderrChunks: Buffer[] = [];
		let stdoutBytes = 0;
		let stderrBytes = 0;
		let stdoutOverflow = false;
		let stderrOverflow = false;
		let timedOut = false;
		let settled = false;

		const appendBounded = (
			chunk: Buffer,
			target: Buffer[],
			currentBytes: number,
		): { nextBytes: number; overflow: boolean } => {
			if (currentBytes >= options.maxOutputBytes) {
				return { nextBytes: currentBytes, overflow: true };
			}
			const remaining = options.maxOutputBytes - currentBytes;
			if (chunk.length > remaining) {
				target.push(chunk.subarray(0, remaining + 4)); // tiny margin for UTF-8 boundary check
				return { nextBytes: options.maxOutputBytes, overflow: true };
			}
			target.push(chunk);
			return { nextBytes: currentBytes + chunk.length, overflow: false };
		};

		child.stdout?.on("data", (chunk: Buffer) => {
			const res = appendBounded(chunk, stdoutChunks, stdoutBytes);
			stdoutBytes = res.nextBytes;
			if (res.overflow) stdoutOverflow = true;
		});

		child.stderr?.on("data", (chunk: Buffer) => {
			const res = appendBounded(chunk, stderrChunks, stderrBytes);
			stderrBytes = res.nextBytes;
			if (res.overflow) stderrOverflow = true;
		});

		const timer = setTimeout(() => {
			timedOut = true;
			killProcessGroup(child.pid, child);
		}, options.timeoutMs);

		const finish = (exitCode: number | null) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			// Unconditionally clean up any orphaned process-group descendants on exit.
			killProcessGroup(child.pid, child);
			const outDecoded = decodeBoundedUtf8(stdoutChunks, options.maxOutputBytes, stdoutOverflow);
			const errDecoded = decodeBoundedUtf8(stderrChunks, options.maxOutputBytes, stderrOverflow);
			resolve({
				exitCode,
				stdout: outDecoded.text,
				stderr: errDecoded.text,
				truncated: stdoutOverflow || stderrOverflow || outDecoded.truncated || errDecoded.truncated,
				timedOut,
			});
		};

		child.on("error", (err) => {
			stderrChunks.push(Buffer.from(err.message, "utf-8"));
			finish(null);
		});

		child.on("close", (code) => {
			finish(code);
		});
	});
}

export async function runJavaVerification(
	rawRequest: JavaVerificationRequest,
	options: JavaRunnerOptions = {},
): Promise<JavaVerificationResult> {
	const startedAt = Date.now();
	const validated = validateJavaVerificationRequest(rawRequest);
	if (!validated.ok) {
		throw new RangeError(validated.error);
	}
	const req = validated.request;
	const timeoutMs = Math.max(
		JAVA_TIMEOUT_MIN_MS,
		Math.min(JAVA_TIMEOUT_MAX_MS, req.timeoutMs ?? JAVA_TIMEOUT_DEFAULT_MS),
	);

	const toolchain = resolveJavaToolchain(options);
	const isolation = detectLinuxIsolation(options);

	const missingTools: string[] = [];
	if (!toolchain.javac) missingTools.push("javac");
	if (req.action === "javap_inspect" && !toolchain.javap) missingTools.push("javap");
	if ((req.action === "compile_and_run" || req.action === "junit_or_assert") && !toolchain.java) {
		missingTools.push("java");
	}
	if (missingTools.length > 0) {
		return {
			status: "blocked_env",
			isolationTier: isolation.tier,
			...(isolation.notice ? { isolationNotice: isolation.notice } : {}),
			exitCode: null,
			stdout: "",
			stderr: `Required JDK tool(s) missing: ${missingTools.join(", ")}. Install OpenJDK and ensure it is on PATH or JAVA_HOME.`,
			truncated: false,
			durationMs: Math.max(0, Date.now() - startedAt),
		};
	}

	const workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-java-verify-"));
	try {
		fs.chmodSync(workspaceDir, 0o700);
		options.onWorkspaceCreated?.(workspaceDir);

		const scrubbedEnv = buildScrubbedJavaEnv(workspaceDir, toolchain);
		const learnerFile = path.join(workspaceDir, `${req.className}.java`);
		fs.writeFileSync(learnerFile, req.learnerSource, { encoding: "utf-8", mode: 0o600 });

		const sourceFiles = [learnerFile];
		let runClassName = req.className;
		if (req.harnessSource && req.action === "junit_or_assert") {
			const harnessClass = extractHarnessClassName(req.harnessSource) ?? `${req.className}Harness`;
			const harnessFile = path.join(workspaceDir, `${harnessClass}.java`);
			fs.writeFileSync(harnessFile, req.harnessSource, { encoding: "utf-8", mode: 0o600 });
			sourceFiles.push(harnessFile);
			runClassName = harnessClass;
		}

		// Step 1: Compile with allowlisted javac + bounded JVM flags (disable annotation processing)
		const compileWrapped = wrapWithIsolation(isolation, workspaceDir, toolchain, toolchain.javac!, [
			"-proc:none",
			"-J-Xmx256m",
			"-J-XX:ActiveProcessorCount=2",
			`-J-Djava.io.tmpdir=${workspaceDir}`,
			"-d",
			workspaceDir,
			...sourceFiles,
		]);
		const compileRes = await runBoundedProcess(compileWrapped.command, compileWrapped.args, {
			cwd: workspaceDir,
			env: scrubbedEnv,
			timeoutMs,
			maxOutputBytes: JAVA_OUTPUT_MAX_BYTES,
		});

		if (compileRes.timedOut) {
			return {
				status: "timeout",
				isolationTier: isolation.tier,
				...(isolation.notice ? { isolationNotice: isolation.notice } : {}),
				exitCode: compileRes.exitCode,
				stdout: compileRes.stdout,
				stderr: compileRes.stderr || `javac exceeded ${timeoutMs}ms timeout.`,
				truncated: compileRes.truncated,
				durationMs: Math.max(0, Date.now() - startedAt),
			};
		}

		if (compileRes.exitCode !== 0) {
			return {
				status: "compile_error",
				isolationTier: isolation.tier,
				...(isolation.notice ? { isolationNotice: isolation.notice } : {}),
				exitCode: compileRes.exitCode,
				stdout: compileRes.stdout,
				stderr: compileRes.stderr,
				truncated: compileRes.truncated,
				durationMs: Math.max(0, Date.now() - startedAt),
			};
		}

		// Step 2: Execute allowlisted javap or java strictly within the remaining wall-clock budget
		const remainingTimeoutMs = timeoutMs - Math.max(0, Date.now() - startedAt);
		if (remainingTimeoutMs <= 0) {
			return {
				status: "timeout",
				isolationTier: isolation.tier,
				...(isolation.notice ? { isolationNotice: isolation.notice } : {}),
				exitCode: null,
				stdout: "",
				stderr: `Execution exceeded ${timeoutMs}ms total timeout before step 2.`,
				truncated: false,
				durationMs: Math.max(0, Date.now() - startedAt),
			};
		}

		if (req.action === "javap_inspect") {
			const flags: readonly JavaJavapFlag[] =
				req.javapFlags && req.javapFlags.length > 0 ? req.javapFlags : ["-c", "-p"];
			const inspectWrapped = wrapWithIsolation(isolation, workspaceDir, toolchain, toolchain.javap!, [
				"-J-Xmx256m",
				"-J-XX:ActiveProcessorCount=2",
				`-J-Djava.io.tmpdir=${workspaceDir}`,
				...flags,
				"-cp",
				workspaceDir,
				req.className,
			]);
			const inspectRes = await runBoundedProcess(inspectWrapped.command, inspectWrapped.args, {
				cwd: workspaceDir,
				env: scrubbedEnv,
				timeoutMs: remainingTimeoutMs,
				maxOutputBytes: JAVA_OUTPUT_MAX_BYTES,
			});
			return {
				status: inspectRes.timedOut
					? "timeout"
					: inspectRes.exitCode === 0
						? "passed"
						: "runtime_error",
				isolationTier: isolation.tier,
				...(isolation.notice ? { isolationNotice: isolation.notice } : {}),
				exitCode: inspectRes.exitCode,
				stdout: inspectRes.stdout,
				stderr: inspectRes.stderr,
				truncated: inspectRes.truncated,
				durationMs: Math.max(0, Date.now() - startedAt),
			};
		}

		const javaArgs = [
			"-Xmx256m",
			"-XX:ActiveProcessorCount=2",
			`-Djava.io.tmpdir=${workspaceDir}`,
			...(req.action === "junit_or_assert" ? ["-ea"] : []),
			"-cp",
			workspaceDir,
			runClassName,
		];
		const runWrapped = wrapWithIsolation(isolation, workspaceDir, toolchain, toolchain.java!, javaArgs);
		const runRes = await runBoundedProcess(runWrapped.command, runWrapped.args, {
			cwd: workspaceDir,
			env: scrubbedEnv,
			timeoutMs: remainingTimeoutMs,
			maxOutputBytes: JAVA_OUTPUT_MAX_BYTES,
		});

		return {
			status: runRes.timedOut
				? "timeout"
				: runRes.exitCode === 0
					? "passed"
					: "runtime_error",
			isolationTier: isolation.tier,
			...(isolation.notice ? { isolationNotice: isolation.notice } : {}),
			exitCode: runRes.exitCode,
			stdout: runRes.stdout,
			stderr: runRes.stderr,
			truncated: runRes.truncated,
			durationMs: Math.max(0, Date.now() - startedAt),
		};
	} finally {
		try {
			fs.rmSync(workspaceDir, { recursive: true, force: true });
		} catch {
			// Best-effort cleanup of disposable workspace.
		}
	}
}
