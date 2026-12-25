/**
 * Atomic Single-Writer Mastery Store (`data/mastery/events.jsonl` +
 * `data/mastery/state.json` via `writeFileAtomicSync`, REQ-006, ADR-001).
 *
 * Guarantees:
 * - Cold-start with missing directory returns a valid empty store.
 * - Truncated or malformed tail lines in `events.jsonl` are skipped cleanly
 *   with a logged warning without corrupting prior records.
 * - `requestId` idempotency prevents duplicate replay updates.
 * - Per-concept async lock serialization prevents concurrent update loss.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { PATHS } from "../../config.ts";
import {
	createFsrsSchedule,
	DEFAULT_MASTERY_SETTINGS,
	rateFsrsSchedule,
	type MasteryEvent,
	type MasteryRecord,
	type MasterySettings,
	type MasteryStateSnapshot,
} from "../core/fsrs6.ts";
import { writeFileAtomicSync } from "./atomic-write.ts";

function resolveDefaultDir(): string {
	return process.env.LH_DATA_DIR
		? path.join(/* turbopackIgnore: true */ path.resolve(process.env.LH_DATA_DIR), "mastery")
		: path.join(/* turbopackIgnore: true */ PATHS.data, "mastery");
}

function emptySnapshot(nowMs: number): MasteryStateSnapshot {
	return {
		version: 1,
		settings: { ...DEFAULT_MASTERY_SETTINGS },
		records: {},
		processedRequestIds: {},
		migrations: {},
		updatedAt: new Date(nowMs).toISOString(),
	};
}

function isValidEvent(value: unknown): value is MasteryEvent {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const e = value as Record<string, unknown>;
	if (e.version !== 1) return false;
	if (typeof e.requestId !== "string" || e.requestId.trim().length === 0) return false;
	if (typeof e.kind !== "string") return false;
	if (typeof e.atMs !== "number" || !Number.isFinite(e.atMs)) return false;
	return true;
}

function isValidSnapshot(value: unknown): value is MasteryStateSnapshot {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const s = value as Record<string, unknown>;
	if (s.version !== 1) return false;
	if (!s.settings || typeof s.settings !== "object" || Array.isArray(s.settings)) return false;
	if (!s.records || typeof s.records !== "object" || Array.isArray(s.records)) return false;
	if (!s.processedRequestIds || typeof s.processedRequestIds !== "object" || Array.isArray(s.processedRequestIds)) {
		return false;
	}
	return true;
}

/**
 * Pure deterministic event reducer used both for live writes and snapshot rebuilds.
 */
export function applyMasteryEventToState(
	state: MasteryStateSnapshot,
	event: MasteryEvent,
): { state: MasteryStateSnapshot; applied: boolean; record?: MasteryRecord } {
	if (Object.hasOwn(state.processedRequestIds, event.requestId)) {
		const existingRecord = event.conceptId ? state.records[event.conceptId] : undefined;
		return { state, applied: false, record: existingRecord };
	}

	const nextRecords: Record<string, MasteryRecord> = { ...state.records };
	let nextSettings: MasterySettings = { ...state.settings };
	const nextProcessed: Record<string, number> = {
		...state.processedRequestIds,
		[event.requestId]: event.atMs,
	};
	const nextMigrations: Record<string, string> = { ...(state.migrations ?? {}) };
	let touchedRecord: MasteryRecord | undefined;

	if (event.kind === "settings_update" && event.settingsPatch) {
		nextSettings = { ...nextSettings, ...event.settingsPatch };
	} else if (event.kind === "detach" && event.conceptId) {
		const existing = nextRecords[event.conceptId];
		if (existing) {
			touchedRecord = {
				...existing,
				graphStatus: "detached",
				version: existing.version + 1,
			};
			nextRecords[event.conceptId] = touchedRecord;
		}
	} else if (event.kind === "migrate_flashcard" && event.conceptId) {
		const existing = nextRecords[event.conceptId];
		const schedule = event.scheduleSnapshot
			? structuredClone(event.scheduleSnapshot)
			: existing?.schedule ?? createFsrsSchedule(event.atMs);
		const record: MasteryRecord = existing
			? {
					...existing,
					label: event.label ?? existing.label,
					statement: event.statement ?? existing.statement,
					schedule: existing.schedule.reps >= schedule.reps ? existing.schedule : schedule,
					version: existing.version + 1,
				}
			: {
					conceptId: event.conceptId,
					graphStatus: event.graphStatus ?? (event.conceptId.startsWith("local:") ? "local" : "linked"),
					label: event.label ?? event.conceptId,
					statement: event.statement ?? "",
					schedule,
					slipCount: 0,
					lastOutcome: null,
					provenance: [
						{
							sourceType: "flashcard",
							at: new Date(event.atMs).toISOString(),
						},
					],
					version: 1,
				};
		nextRecords[event.conceptId] = record;
		touchedRecord = record;
	} else if (event.kind === "review" && event.conceptId) {
		const existing = nextRecords[event.conceptId];
		const baseSchedule = existing ? existing.schedule : createFsrsSchedule(event.atMs);
		let nextSchedule = baseSchedule;

		if (event.outcome === "slip") {
			// Slip-vs-Gap invariant (REQ-002): isolated slip increments slipCount without wiping FSRS stability.
			nextSchedule = { ...baseSchedule };
		} else if (event.rating !== undefined) {
			nextSchedule = rateFsrsSchedule(baseSchedule, event.rating, event.atMs, {
				retention: nextSettings.desiredRetention,
				dayStart: nextSettings.dayStartHour,
			});
		}

		const provenanceEntry = {
			sourceType: event.sourceType ?? ("teach" as const),
			...(event.chatId ? { chatId: event.chatId } : {}),
			at: new Date(event.atMs).toISOString(),
		};

		const record: MasteryRecord = {
			conceptId: event.conceptId,
			graphStatus:
				existing?.graphStatus ??
				event.graphStatus ??
				(event.conceptId.startsWith("local:") ? "local" : "linked"),
			label: event.label ?? existing?.label ?? event.conceptId,
			statement: event.statement ?? existing?.statement ?? "",
			schedule: nextSchedule,
			slipCount: (existing?.slipCount ?? 0) + (event.outcome === "slip" ? 1 : 0),
			lastOutcome: event.outcome ?? existing?.lastOutcome ?? null,
			provenance: [...(existing?.provenance ?? []), provenanceEntry],
			version: (existing?.version ?? 0) + 1,
		};
		nextRecords[event.conceptId] = record;
		touchedRecord = record;
	}

	return {
		applied: true,
		record: touchedRecord,
		state: {
			version: 1,
			settings: nextSettings,
			records: nextRecords,
			processedRequestIds: nextProcessed,
			migrations: nextMigrations,
			updatedAt: new Date(event.atMs).toISOString(),
		},
	};
}

export interface MasteryStore {
	readonly directory: string;
	readonly eventsFile: string;
	readonly stateFile: string;
	readEvents(): MasteryEvent[];
	readState(nowMs?: number): MasteryStateSnapshot;
	recordEvent(event: MasteryEvent): { applied: boolean; deduplicated: boolean; state: MasteryStateSnapshot; record?: MasteryRecord };
	writeState(state: MasteryStateSnapshot): void;
	withConceptLock<T>(conceptId: string, fn: () => Promise<T> | T): Promise<T>;
	withStoreLock<T>(fn: () => Promise<T> | T): Promise<T>;
}

export function createMasteryStore(
	directory?: string,
	logger: Pick<Console, "warn"> = console,
): MasteryStore {
	const conceptLocks = new Map<string, Promise<void>>();
	let storeLock: Promise<void> = Promise.resolve();

	const getDir = () => directory ?? resolveDefaultDir();
	const getEventsFile = () => path.join(/* turbopackIgnore: true */ getDir(), "events.jsonl");
	const getStateFile = () => path.join(/* turbopackIgnore: true */ getDir(), "state.json");

	function readEvents(): MasteryEvent[] {
		const file = getEventsFile();
		let raw: string;
		try {
			raw = fs.readFileSync(file, "utf-8");
		} catch (error) {
			if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return [];
			logger.warn("[mastery-store] failed to read events.jsonl; treating as empty:", error);
			return [];
		}

		const events: MasteryEvent[] = [];
		const lines = raw.split(/\r?\n/);
		for (let i = 0; i < lines.length; i++) {
			const line = lines[i]!.trim();
			if (!line) continue;
			try {
				const parsed: unknown = JSON.parse(line);
				if (isValidEvent(parsed)) {
					events.push(parsed);
				} else {
					logger.warn(`[mastery-store] skipping invalid event schema at events.jsonl:${i + 1}`);
				}
			} catch (error) {
				logger.warn(
					`[mastery-store] skipping malformed/truncated line at events.jsonl:${i + 1}:`,
					error instanceof Error ? error.message : String(error),
				);
			}
		}
		return events;
	}

	function rebuildFromEvents(nowMs: number): MasteryStateSnapshot {
		const events = readEvents();
		let state = emptySnapshot(nowMs);
		for (const ev of events) {
			state = applyMasteryEventToState(state, ev).state;
		}
		return state;
	}

	function writeState(state: MasteryStateSnapshot): void {
		const dir = getDir();
		fs.mkdirSync(dir, { recursive: true });
		writeFileAtomicSync(getStateFile(), JSON.stringify(state, null, "\t"));
	}

	function readState(nowMs = Date.now()): MasteryStateSnapshot {
		const stateFile = getStateFile();
		try {
			const raw = fs.readFileSync(stateFile, "utf-8");
			const parsed: unknown = JSON.parse(raw);
			if (isValidSnapshot(parsed)) {
				let snapshot: MasteryStateSnapshot = {
					...parsed,
					settings: { ...DEFAULT_MASTERY_SETTINGS, ...parsed.settings },
					migrations: parsed.migrations ?? {},
				};
				// WAL crash-window catch-up: replay any events appended to events.jsonl
				// that did not land in state.json prior to an interrupted write.
				const events = readEvents();
				let replayedAny = false;
				for (const ev of events) {
					if (!Object.hasOwn(snapshot.processedRequestIds, ev.requestId)) {
						snapshot = applyMasteryEventToState(snapshot, ev).state;
						replayedAny = true;
					}
				}
				if (replayedAny) {
					writeState(snapshot);
				}
				return snapshot;
			}
			logger.warn("[mastery-store] invalid state.json schema; rebuilding from events.jsonl");
		} catch (error) {
			if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
				const events = readEvents();
				if (events.length === 0) return emptySnapshot(nowMs);
				let rebuilt = emptySnapshot(nowMs);
				for (const ev of events) rebuilt = applyMasteryEventToState(rebuilt, ev).state;
				return rebuilt;
			}
			logger.warn(
				"[mastery-store] corrupt state.json; rebuilding from events.jsonl:",
				error instanceof Error ? error.message : String(error),
			);
		}
		const rebuilt = rebuildFromEvents(nowMs);
		writeState(rebuilt);
		return rebuilt;
	}

	function recordEvent(event: MasteryEvent): {
		applied: boolean;
		deduplicated: boolean;
		state: MasteryStateSnapshot;
		record?: MasteryRecord;
	} {
		if (!isValidEvent(event)) {
			throw new RangeError("Invalid MasteryEvent");
		}
		const current = readState(event.atMs);
		if (Object.hasOwn(current.processedRequestIds, event.requestId)) {
			return {
				applied: false,
				deduplicated: true,
				state: current,
				record: event.conceptId ? current.records[event.conceptId] : undefined,
			};
		}
		const result = applyMasteryEventToState(current, event);
		const dir = getDir();
		fs.mkdirSync(dir, { recursive: true });
		fs.appendFileSync(getEventsFile(), `${JSON.stringify(event)}\n`, "utf-8");
		writeState(result.state);
		return {
			applied: result.applied,
			deduplicated: !result.applied,
			state: result.state,
			record: result.record,
		};
	}

	async function withConceptLock<T>(conceptId: string, fn: () => Promise<T> | T): Promise<T> {
		const prior = conceptLocks.get(conceptId) ?? Promise.resolve();
		let release!: () => void;
		const next = new Promise<void>((resolve) => {
			release = resolve;
		});
		const tail = prior.then(() => next);
		conceptLocks.set(conceptId, tail);
		await prior;
		try {
			return await fn();
		} finally {
			release();
			if (conceptLocks.get(conceptId) === tail) {
				conceptLocks.delete(conceptId);
			}
		}
	}

	async function withStoreLock<T>(fn: () => Promise<T> | T): Promise<T> {
		const prior = storeLock;
		let release!: () => void;
		const next = new Promise<void>((resolve) => {
			release = resolve;
		});
		storeLock = prior.then(() => next);
		await prior;
		try {
			return await fn();
		} finally {
			release();
		}
	}

	return {
		get directory() {
			return getDir();
		},
		get eventsFile() {
			return getEventsFile();
		},
		get stateFile() {
			return getStateFile();
		},
		readEvents,
		readState,
		recordEvent,
		writeState,
		withConceptLock,
		withStoreLock,
	};
}

export const masteryStore = createMasteryStore();
