/**
 * Atomic per-chat Mission Clock sidecar store (`data/missions/<chatId>.json`, REQ-012, ADR-004).
 *
 * Uses `writeFileAtomicSync` and warns explicitly on corrupt/malformed JSON
 * instead of silently swallowing storage errors.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { PATHS } from "../../config.ts";
import {
	isAllowedMissionDuration,
	type MissionPhase,
	type MissionState,
	type MissionSynthesis,
} from "../core/mission.ts";
import { writeFileAtomicSync } from "./atomic-write.ts";

const VALID_PHASES = new Set<MissionPhase>([
	"active",
	"wrap_warning",
	"synthesis_locked",
	"completed",
	"deferred",
]);
const VALID_INPUT_MODES = new Set(["text", "stt", "mixed"]);

function resolveDefaultDir(): string {
	return process.env.LH_DATA_DIR
		? path.join(/* turbopackIgnore: true */ path.resolve(process.env.LH_DATA_DIR), "missions")
		: path.join(/* turbopackIgnore: true */ PATHS.data, "missions");
}

export function isValidMissionChatId(chatId: string): boolean {
	return /^[A-Za-z0-9_-]+$/.test(chatId);
}

function assertValidChatId(chatId: string): void {
	if (!isValidMissionChatId(chatId)) {
		throw new Error(`Invalid mission chat id: ${chatId}`);
	}
}

function isValidSynthesis(value: unknown): value is MissionSynthesis {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const s = value as Record<string, unknown>;
	if (typeof s.startedAtMs !== "number" || !Number.isFinite(s.startedAtMs)) return false;
	if (s.submittedAtMs !== undefined && (typeof s.submittedAtMs !== "number" || !Number.isFinite(s.submittedAtMs))) {
		return false;
	}
	if (typeof s.inputMode !== "string" || !VALID_INPUT_MODES.has(s.inputMode)) return false;
	if (typeof s.recallText !== "string") return false;
	if (!Array.isArray(s.matchedConceptIds) || !s.matchedConceptIds.every((id) => typeof id === "string")) {
		return false;
	}
	if (!Array.isArray(s.missedConceptIds) || !s.missedConceptIds.every((id) => typeof id === "string")) {
		return false;
	}
	if (typeof s.promotedToMastery !== "boolean") return false;
	return true;
}

function isValidMissionState(value: unknown, expectedChatId: string): value is MissionState {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const m = value as Record<string, unknown>;
	if (m.version !== 1) return false;
	if (m.chatId !== expectedChatId) return false;
	if (typeof m.targetText !== "string" || m.targetText.trim().length === 0) return false;
	if (!isAllowedMissionDuration(m.durationMs)) return false;
	if (typeof m.startedAtMs !== "number" || !Number.isFinite(m.startedAtMs)) return false;
	if (m.pausedAtMs !== null && (typeof m.pausedAtMs !== "number" || !Number.isFinite(m.pausedAtMs))) {
		return false;
	}
	if (
		typeof m.accumulatedPauseMs !== "number" ||
		!Number.isFinite(m.accumulatedPauseMs) ||
		m.accumulatedPauseMs < 0
	) {
		return false;
	}
	if (typeof m.phase !== "string" || !VALID_PHASES.has(m.phase as MissionPhase)) return false;
	if (m.synthesis !== undefined && !isValidSynthesis(m.synthesis)) return false;
	return true;
}

export interface MissionStore {
	readonly directory: string;
	filePath(chatId: string): string;
	read(chatId: string): MissionState | null;
	write(state: MissionState): void;
	remove(chatId: string): void;
	withLock<T>(chatId: string, fn: () => Promise<T> | T): Promise<T>;
}

export function createMissionStore(
	directory?: string,
	logger: Pick<Console, "warn"> = console,
): MissionStore {
	const locks = new Map<string, Promise<void>>();
	const getDir = () => directory ?? resolveDefaultDir();

	function filePath(chatId: string): string {
		assertValidChatId(chatId);
		return path.join(/* turbopackIgnore: true */ getDir(), `${chatId}.json`);
	}

	function write(state: MissionState): void {
		assertValidChatId(state.chatId);
		const dir = getDir();
		fs.mkdirSync(dir, { recursive: true });
		writeFileAtomicSync(path.join(/* turbopackIgnore: true */ dir, `${state.chatId}.json`), JSON.stringify(state, null, "\t"));
	}

	function read(chatId: string): MissionState | null {
		const file = filePath(chatId);
		let raw: string;
		try {
			raw = fs.readFileSync(file, "utf-8");
		} catch (error) {
			if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return null;
			logger.warn(`[mission-store] failed to read mission sidecar for ${chatId}:`, error);
			return null;
		}
		try {
			const parsed: unknown = JSON.parse(raw);
			if (isValidMissionState(parsed, chatId)) {
				return parsed;
			}
			logger.warn(`[mission-store] invalid schema in mission sidecar for ${chatId}; ignoring corrupt file`);
		} catch (error) {
			logger.warn(
				`[mission-store] malformed JSON in mission sidecar for ${chatId}; ignoring corrupt file:`,
				error instanceof Error ? error.message : String(error),
			);
		}
		return null;
	}

	function remove(chatId: string): void {
		const file = filePath(chatId);
		try {
			fs.unlinkSync(file);
		} catch (error) {
			if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
				logger.warn(`[mission-store] failed to remove mission sidecar for ${chatId}:`, error);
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
		write,
		remove,
		withLock,
	};
}

export const missionStore = createMissionStore();
