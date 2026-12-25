/**
 * Compaction-proof per-chat Supervisor FSM sidecar store
 * (`data/supervisor/<chatId>.json`, REQ-023, ADR-002).
 *
 * Persisted outside `ChatRecord.messages` via `writeFileAtomicSync` so context
 * compaction (`src/core/compaction.ts` / `src/server/compaction.ts`), turn
 * abort/retry, or browser reloads never reset Hint-Rung state.
 * Malformed JSON triggers an explicit warning + safe reset (never crashes turn
 * admission and never swallows errors silently).
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { PATHS } from "../../config.ts";
import {
	createInitialSupervisorState,
	isHintRung,
	type OutcomeClass,
	type SupervisorState,
} from "../core/supervisor/fsm.ts";
import { writeFileAtomicSync } from "./atomic-write.ts";

const VALID_OUTCOMES = new Set<OutcomeClass>([
	"clean",
	"slip",
	"hinted",
	"gap",
	"escape_example",
	"timeout",
]);

function resolveDefaultDir(): string {
	return process.env.LH_DATA_DIR
		? path.join(/* turbopackIgnore: true */ path.resolve(process.env.LH_DATA_DIR), "supervisor")
		: path.join(/* turbopackIgnore: true */ PATHS.data, "supervisor");
}

function assertValidChatId(chatId: string): void {
	if (!/^[A-Za-z0-9_-]+$/.test(chatId)) {
		throw new Error(`Invalid supervisor chat id: ${chatId}`);
	}
}

function isValidSupervisorState(value: unknown, expectedChatId: string): value is SupervisorState {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const s = value as Record<string, unknown>;
	if (s.version !== 1) return false;
	if (s.chatId !== expectedChatId) return false;
	if (s.conceptId !== null && typeof s.conceptId !== "string") return false;
	if (!isHintRung(s.currentRung)) return false;
	if (typeof s.consecutiveMisses !== "number" || !Number.isInteger(s.consecutiveMisses) || s.consecutiveMisses < 0) {
		return false;
	}
	if (
		typeof s.consecutiveCleanPasses !== "number" ||
		!Number.isInteger(s.consecutiveCleanPasses) ||
		s.consecutiveCleanPasses < 0
	) {
		return false;
	}
	if (typeof s.burstMode !== "boolean") return false;
	if (s.lastOutcome !== null && (typeof s.lastOutcome !== "string" || !VALID_OUTCOMES.has(s.lastOutcome as OutcomeClass))) {
		return false;
	}
	if (s.activeCommitmentHash !== null && typeof s.activeCommitmentHash !== "string") return false;
	if (
		typeof s.revisionCountThisTurn !== "number" ||
		!Number.isInteger(s.revisionCountThisTurn) ||
		s.revisionCountThisTurn < 0
	) {
		return false;
	}
	if (typeof s.updatedAt !== "string" || s.updatedAt.length === 0) return false;
	return true;
}

export interface SupervisorStore {
	readonly directory: string;
	filePath(chatId: string): string;
	read(chatId: string, nowMs?: number): SupervisorState | null;
	readOrCreate(chatId: string, nowMs?: number, conceptId?: string | null): SupervisorState;
	write(state: SupervisorState): void;
	remove(chatId: string): void;
	withLock<T>(chatId: string, fn: () => Promise<T> | T): Promise<T>;
}

export function createSupervisorStore(
	directory?: string,
	logger: Pick<Console, "warn"> = console,
): SupervisorStore {
	const locks = new Map<string, Promise<void>>();
	const getDir = () => directory ?? resolveDefaultDir();

	function filePath(chatId: string): string {
		assertValidChatId(chatId);
		return path.join(/* turbopackIgnore: true */ getDir(), `${chatId}.json`);
	}

	function write(state: SupervisorState): void {
		assertValidChatId(state.chatId);
		const dir = getDir();
		fs.mkdirSync(dir, { recursive: true });
		writeFileAtomicSync(path.join(/* turbopackIgnore: true */ dir, `${state.chatId}.json`), JSON.stringify(state, null, "\t"));
	}

	function read(chatId: string, nowMs = Date.now()): SupervisorState | null {
		const file = filePath(chatId);
		let raw: string;
		try {
			raw = fs.readFileSync(file, "utf-8");
		} catch (error) {
			const code = (error as NodeJS.ErrnoException)?.code;
			if (code === "ENOENT") return null;
			logger.warn(`[supervisor-store] failed to read sidecar for ${chatId}; resetting safely:`, error);
			const reset = createInitialSupervisorState(chatId, nowMs);
			write(reset);
			return reset;
		}

		try {
			const parsed: unknown = JSON.parse(raw);
			if (isValidSupervisorState(parsed, chatId)) {
				return parsed;
			}
			logger.warn(
				`[supervisor-store] invalid schema in sidecar for ${chatId}; resetting to initial H0 state`,
			);
		} catch (error) {
			logger.warn(
				`[supervisor-store] malformed JSON in sidecar for ${chatId}; resetting to initial H0 state:`,
				error instanceof Error ? error.message : String(error),
			);
		}

		const reset = createInitialSupervisorState(chatId, nowMs);
		write(reset);
		return reset;
	}

	function readOrCreate(
		chatId: string,
		nowMs = Date.now(),
		conceptId: string | null = null,
	): SupervisorState {
		const existing = read(chatId, nowMs);
		if (existing) return existing;
		const fresh = createInitialSupervisorState(chatId, nowMs, conceptId);
		write(fresh);
		return fresh;
	}

	function remove(chatId: string): void {
		const file = filePath(chatId);
		try {
			fs.unlinkSync(file);
		} catch (error) {
			if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
				logger.warn(`[supervisor-store] failed to remove sidecar for ${chatId}:`, error);
			}
		}
	}

	async function withLock<T>(chatId: string, fn: () => Promise<T> | T): Promise<T> {
		assertValidChatId(chatId);
		const prior = locks.get(chatId) ?? Promise.resolve();
		let release!: () => void;
		const next = new Promise<void>((resolve) => {
			release = resolve;
		});
		const tail = prior.then(() => next);
		locks.set(chatId, tail);
		await prior;
		try {
			return await fn();
		} finally {
			release();
			if (locks.get(chatId) === tail) {
				locks.delete(chatId);
			}
		}
	}

	return {
		get directory() {
			return getDir();
		},
		filePath,
		read,
		readOrCreate,
		write,
		remove,
		withLock,
	};
}

export const supervisorStore = createSupervisorStore();
