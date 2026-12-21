/**
 * Single-Writer Core Mastery Service (SPEC.md §4.3, REQ-007, REQ-008, ADR-001).
 *
 * Sole authoritative FSRS-6 writer across Teach checks, Practice `conclude`,
 * Synthesis recaps, KG deletion reconciliation, and the Flashcards plugin
 * bridge. All writes flow into `data/mastery/events.jsonl` + atomic `state.json`.
 */

import * as fs from "node:fs";
import type { AssistantMessage, ToolResultMessage } from "@earendil-works/pi-ai";
import { emit } from "../core/events.ts";
import {
	fsrsDayBounds,
	type FsrsRating,
	type FsrsSchedule,
	type MasteryGraphStatus,
	type MasteryRecord,
	type MasterySettings,
	type MasterySourceType,
	type MasteryStateSnapshot,
} from "../core/fsrs6.ts";
import type { LhMessage } from "../core/native-messages.ts";
import type { PluginMasteryBridge } from "../core/plugins.ts";
import type { OutcomeClass } from "../core/supervisor/fsm.ts";
import { masteryStore, type MasteryStore } from "../store/mastery.ts";

export interface RecordMasteryReviewInput {
	conceptId: string;
	rating: FsrsRating;
	requestId: string;
	sourceType: MasterySourceType;
	chatId?: string;
	label?: string;
	statement?: string;
	graphStatus?: MasteryGraphStatus;
	outcome?: OutcomeClass;
	nowMs?: number;
}

export interface RecordMasteryReviewResult {
	applied: boolean;
	deduplicated: boolean;
	record: MasteryRecord;
	state: MasteryStateSnapshot;
}

export interface LegacyMigrationResult {
	imported: number;
	skipped: number;
	migratedIds: string[];
}

export interface MasteryService {
	readonly store: MasteryStore;
	getState(nowMs?: number): MasteryStateSnapshot;
	getRecord(conceptId: string, nowMs?: number): MasteryRecord | null;
	countTodayActivity(nowMs?: number): { reviewedTodayCount: number; introducedTodayCount: number };
	recordReview(input: RecordMasteryReviewInput): Promise<RecordMasteryReviewResult>;
	recordReviewSync(input: RecordMasteryReviewInput): RecordMasteryReviewResult;
	updateSettings(patch: Partial<MasterySettings>, requestId: string, nowMs?: number): MasteryStateSnapshot;
	reconcileDeletedNodes(removedNodeIds: readonly string[], nowMs?: number): { detachedIds: string[] };
	reconcileDeletedNodesBySnapshot(
		beforeIds: ReadonlySet<string>,
		afterIds: ReadonlySet<string>,
		nowMs?: number,
	): { detachedIds: string[] };
	migrateLegacyFlashcards(flashcardsJsonPath: string, nowMs?: number): LegacyMigrationResult;
	recordTurnOutcomesFromTranscript(
		chatId: string,
		kind: "teach" | "practice",
		messages: readonly LhMessage[],
		nowMs?: number,
	): { recorded: number };
	createFlashcardsBridge(): PluginMasteryBridge;
}

function validateRating(rating: number): FsrsRating {
	if (rating !== 1 && rating !== 2 && rating !== 3 && rating !== 4) {
		throw new RangeError(`Invalid FSRS rating: ${String(rating)} (expected 1..4)`);
	}
	return rating;
}

function mapPracticeOutcome(rawOutcome: unknown): { rating: FsrsRating; outcome: OutcomeClass } | null {
	const value = typeof rawOutcome === "string" ? rawOutcome.toLowerCase() : "";
	if (value === "dismissed") return null;
	if (value === "solved" || value === "clean" || value === "correct" || value === "passed") {
		return { rating: 3, outcome: "clean" };
	}
	if (value === "solvedwithhints" || value === "hinted" || value === "assisted" || value === "partial") {
		return { rating: 2, outcome: "hinted" };
	}
	return { rating: 1, outcome: "gap" };
}

function mapTeachVerdict(verdict: unknown): { rating: FsrsRating; outcome: OutcomeClass } {
	const value = typeof verdict === "string" ? verdict.toLowerCase() : "";
	if (value === "correct" || value === "clean" || value === "right" || value === "pass") {
		return { rating: 3, outcome: "clean" };
	}
	if (value === "partial" || value === "hinted") {
		return { rating: 2, outcome: "hinted" };
	}
	return { rating: 1, outcome: "gap" };
}

function isValidLegacySchedule(value: unknown): value is FsrsSchedule {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const s = value as Record<string, unknown>;
	return (
		typeof s.due === "number" &&
		Number.isFinite(s.due) &&
		typeof s.stability === "number" &&
		typeof s.difficulty === "number" &&
		typeof s.reps === "number" &&
		typeof s.state === "number" &&
		s.state >= 0 &&
		s.state <= 3
	);
}

export function createMasteryService(
	store: MasteryStore = masteryStore,
	logger: Pick<Console, "warn"> = console,
): MasteryService {
	function getState(nowMs = Date.now()): MasteryStateSnapshot {
		return store.readState(nowMs);
	}

	function getRecord(conceptId: string, nowMs = Date.now()): MasteryRecord | null {
		return store.readState(nowMs).records[conceptId] ?? null;
	}

	function countTodayActivity(nowMs = Date.now()): {
		reviewedTodayCount: number;
		introducedTodayCount: number;
	} {
		const state = store.readState(nowMs);
		const { start, end } = fsrsDayBounds(nowMs, state.settings.dayStartHour);
		const events = store.readEvents();
		const seenBeforeToday = new Set<string>();
		const introducedToday = new Set<string>();
		let reviewedTodayCount = 0;

		for (const ev of events) {
			if (!ev.conceptId) continue;
			if (ev.kind === "migrate_flashcard") {
				if ((ev.scheduleSnapshot?.reps ?? 0) > 0 && ev.atMs < start) {
					seenBeforeToday.add(ev.conceptId);
				}
				continue;
			}
			if (ev.kind !== "review") continue;
			if (ev.atMs < start) {
				seenBeforeToday.add(ev.conceptId);
			} else if (ev.atMs >= start && ev.atMs < end) {
				reviewedTodayCount += 1;
				if (!seenBeforeToday.has(ev.conceptId) && !introducedToday.has(ev.conceptId)) {
					introducedToday.add(ev.conceptId);
				}
			}
		}

		return {
			reviewedTodayCount,
			introducedTodayCount: introducedToday.size,
		};
	}

	function recordReviewSync(input: RecordMasteryReviewInput): RecordMasteryReviewResult {
		if (!input.conceptId || typeof input.conceptId !== "string" || input.conceptId.trim().length === 0) {
			throw new RangeError("conceptId must be a non-empty string");
		}
		if (!input.requestId || typeof input.requestId !== "string" || input.requestId.trim().length === 0) {
			throw new RangeError("requestId must be a non-empty string");
		}
		const rating = validateRating(input.rating);
		const atMs = input.nowMs ?? Date.now();
		const res = store.recordEvent({
			version: 1,
			requestId: input.requestId,
			kind: "review",
			conceptId: input.conceptId,
			rating,
			sourceType: input.sourceType,
			chatId: input.chatId,
			label: input.label,
			statement: input.statement,
			graphStatus: input.graphStatus,
			outcome: input.outcome ?? (rating >= 3 ? "clean" : rating === 2 ? "hinted" : "gap"),
			atMs,
		});
		if (res.applied) {
			emit("mastery-changed", {});
		}
		const record = res.record ?? res.state.records[input.conceptId]!;
		return {
			applied: res.applied,
			deduplicated: res.deduplicated,
			record,
			state: res.state,
		};
	}

	async function recordReview(input: RecordMasteryReviewInput): Promise<RecordMasteryReviewResult> {
		return store.withConceptLock(input.conceptId, () =>
			store.withStoreLock(() => recordReviewSync(input)),
		);
	}

	function updateSettings(
		patch: Partial<MasterySettings>,
		requestId: string,
		nowMs = Date.now(),
	): MasteryStateSnapshot {
		const res = store.recordEvent({
			version: 1,
			requestId,
			kind: "settings_update",
			settingsPatch: patch,
			atMs: nowMs,
		});
		if (res.applied) {
			emit("mastery-changed", {});
		}
		return res.state;
	}

	function reconcileDeletedNodes(
		removedNodeIds: readonly string[],
		nowMs = Date.now(),
	): { detachedIds: string[] } {
		if (removedNodeIds.length === 0) return { detachedIds: [] };
		const detachedIds: string[] = [];
		const uniqueIds = [...new Set(removedNodeIds)];
		for (const nodeId of uniqueIds) {
			const state = store.readState(nowMs);
			const existing = state.records[nodeId];
			if (!existing || existing.graphStatus === "detached") continue;
			const res = store.recordEvent({
				version: 1,
				requestId: `detach:${nodeId}:v${existing.version}`,
				kind: "detach",
				conceptId: nodeId,
				atMs: nowMs,
			});
			if (res.applied) {
				detachedIds.push(nodeId);
			}
		}
		if (detachedIds.length > 0) {
			emit("mastery-changed", {});
		}
		return { detachedIds };
	}

	function reconcileDeletedNodesBySnapshot(
		beforeIds: ReadonlySet<string>,
		afterIds: ReadonlySet<string>,
		nowMs = Date.now(),
	): { detachedIds: string[] } {
		const removed: string[] = [];
		for (const id of beforeIds) {
			if (!afterIds.has(id)) removed.push(id);
		}
		return reconcileDeletedNodes(removed, nowMs);
	}

	function migrateLegacyFlashcards(
		flashcardsJsonPath: string,
		nowMs = Date.now(),
	): LegacyMigrationResult {
		let raw: string;
		try {
			raw = fs.readFileSync(flashcardsJsonPath, "utf-8");
		} catch (error) {
			if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
				return { imported: 0, skipped: 0, migratedIds: [] };
			}
			logger.warn(`[mastery-service] failed reading legacy flashcards file ${flashcardsJsonPath}:`, error);
			return { imported: 0, skipped: 0, migratedIds: [] };
		}

		let parsed: unknown;
		try {
			parsed = JSON.parse(raw);
		} catch (error) {
			logger.warn(
				`[mastery-service] malformed legacy flashcards JSON at ${flashcardsJsonPath}; skipping migration:`,
				error instanceof Error ? error.message : String(error),
			);
			return { imported: 0, skipped: 0, migratedIds: [] };
		}

		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			return { imported: 0, skipped: 0, migratedIds: [] };
		}
		const propositions = (parsed as { propositions?: unknown }).propositions;
		if (!propositions || typeof propositions !== "object" || Array.isArray(propositions)) {
			return { imported: 0, skipped: 0, migratedIds: [] };
		}

		let imported = 0;
		let skipped = 0;
		const migratedIds: string[] = [];

		for (const [propId, entry] of Object.entries(propositions as Record<string, unknown>)) {
			if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
			const prop = entry as Record<string, unknown>;
			const schedule = isValidLegacySchedule(prop.schedule) ? prop.schedule : undefined;
			const origin = typeof prop.origin === "string" ? prop.origin : undefined;
			const graphStatus: MasteryGraphStatus =
				origin === "file" || origin === "manual" || propId.startsWith("local:") || propId.startsWith("file:")
					? "local"
					: "linked";

			const res = store.recordEvent({
				version: 1,
				requestId: `migrate:flashcard:${propId}`,
				kind: "migrate_flashcard",
				conceptId: propId,
				label: typeof prop.name === "string" ? prop.name : propId,
				statement: typeof prop.statement === "string" ? prop.statement : "",
				graphStatus,
				scheduleSnapshot: schedule,
				atMs: nowMs,
			});

			if (res.applied) {
				imported += 1;
				migratedIds.push(propId);
			} else {
				skipped += 1;
			}
		}

		if (imported > 0) {
			emit("mastery-changed", {});
		}
		return { imported, skipped, migratedIds };
	}

	function recordTurnOutcomesFromTranscript(
		chatId: string,
		kind: "teach" | "practice",
		messages: readonly LhMessage[],
		nowMs = Date.now(),
	): { recorded: number } {
		let recorded = 0;

		if (kind === "practice") {
			// Map clean problem poses -> target proposition IDs, then match clean conclude calls.
			const cleanToolIds = new Set<string>();
			for (const msg of messages) {
				const tr = msg as ToolResultMessage & { role?: string };
				if (tr.role === "toolResult" && !tr.isError && typeof tr.toolCallId === "string") {
					cleanToolIds.add(tr.toolCallId);
				}
			}

			let activeTargets: string[] = [];
			for (const msg of messages) {
				const assistant = msg as AssistantMessage & { role?: string };
				if (assistant.role !== "assistant" || !Array.isArray(assistant.content)) continue;
				for (const block of assistant.content) {
					if (block.type !== "toolCall" || !cleanToolIds.has(block.id)) continue;
					const args = block.arguments as Record<string, unknown> | undefined;
					if (block.name === "problem" && args && Array.isArray(args.target)) {
						activeTargets = args.target.filter((t): t is string => typeof t === "string" && t.length > 0);
					} else if (block.name === "conclude" && activeTargets.length > 0) {
						const mapped = mapPracticeOutcome(args?.outcome);
						if (mapped !== null) {
							for (const conceptId of activeTargets) {
								const res = recordReviewSync({
									conceptId,
									rating: mapped.rating,
									outcome: mapped.outcome,
									requestId: `practice:${chatId}:${block.id}:${conceptId}`,
									sourceType: "practice",
									chatId,
									nowMs,
								});
								if (res.applied) recorded += 1;
							}
						}
						activeTargets = [];
					}
				}
			}
		} else {
			// Teach: resolve nodeId from the matching assistant quiz/explain toolCall
			// (production buildAnswer omits nodeId from toolResult.details), falling back
			// to details.nodeId / details.conceptId if present.
			const callConceptById = new Map<string, string>();
			for (const msg of messages) {
				const assistant = msg as AssistantMessage & { role?: string };
				if (assistant.role !== "assistant" || !Array.isArray(assistant.content)) continue;
				for (const block of assistant.content) {
					if (block.type !== "toolCall") continue;
					const args = block.arguments as Record<string, unknown> | undefined;
					const nodeId =
						typeof args?.nodeId === "string" && args.nodeId.trim().length > 0
							? args.nodeId.trim()
							: typeof args?.conceptId === "string" && args.conceptId.trim().length > 0
								? args.conceptId.trim()
								: null;
					if (nodeId) callConceptById.set(block.id, nodeId);
				}
			}

			for (const msg of messages) {
				const tr = msg as ToolResultMessage & {
					role?: string;
					details?: Record<string, unknown> | null;
				};
				if (tr.role !== "toolResult" || tr.isError || !tr.details || typeof tr.details !== "object") continue;
				const details = tr.details;
				const conceptId =
					callConceptById.get(tr.toolCallId) ??
					(typeof details.nodeId === "string"
						? details.nodeId
						: typeof details.conceptId === "string"
							? details.conceptId
							: null);
				if (!conceptId) continue;
				const verdict = details.verdict ?? (details.correct === true ? "correct" : details.correct === false ? "incorrect" : null);
				if (verdict === null) continue;
				const mapped = mapTeachVerdict(verdict);
				const res = recordReviewSync({
					conceptId,
					rating: mapped.rating,
					outcome: mapped.outcome,
					requestId: `teach:${chatId}:${tr.toolCallId}:${conceptId}`,
					sourceType: "teach",
					chatId,
					nowMs,
				});
				if (res.applied) recorded += 1;
			}
		}

		return { recorded };
	}

	function createFlashcardsBridge(): PluginMasteryBridge {
		return {
			migrateLegacyFile(filePath: string) {
				return migrateLegacyFlashcards(filePath, Date.now());
			},
			getRecord(conceptId: string) {
				return getRecord(conceptId, Date.now());
			},
			getSettings() {
				return getState(Date.now()).settings;
			},
			isDetached(conceptId: string) {
				return getRecord(conceptId, Date.now())?.graphStatus === "detached";
			},
			recordReview(input) {
				const result = recordReviewSync({
					conceptId: input.conceptId,
					rating: input.rating,
					requestId: input.requestId,
					sourceType: "flashcard",
					label: input.label,
					statement: input.statement,
					graphStatus: input.graphStatus,
					nowMs: input.nowMs,
				});
				return {
					applied: result.applied,
					deduplicated: result.deduplicated,
					schedule: result.record.schedule,
					graphStatus: result.record.graphStatus,
				};
			},
		};
	}

	return {
		store,
		getState,
		getRecord,
		countTodayActivity,
		recordReview,
		recordReviewSync,
		updateSettings,
		reconcileDeletedNodes,
		reconcileDeletedNodesBySnapshot,
		migrateLegacyFlashcards,
		recordTurnOutcomesFromTranscript,
		createFlashcardsBridge,
	};
}

export const masteryService = createMasteryService();
