/**
 * Pure FSRS-6 spaced-repetition engine and Mastery Ledger data contracts
 * (SPEC.md §4.3, REQ-006, ADR-001).
 *
 * Pure core module: zero I/O, zero Node builtins, zero implicit clock
 * (every timestamp is explicitly injected via `nowMs`).
 *
 * Portions adapted from ts-fsrs@5.2.3 (FSRS-6) with the 5.3.1 (PR #315)
 * learning-step fix: https://github.com/open-spaced-repetition/ts-fsrs
 *
 * MIT License
 *
 * Copyright (c) 2025 Open Spaced Repetition
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

import type { OutcomeClass } from "./supervisor/fsm.ts";

export type FsrsRating = 1 | 2 | 3 | 4;
export type FsrsState = 0 | 1 | 2 | 3;

export interface FsrsSchedule {
	due: number;
	dueDay?: string;
	stability: number;
	difficulty: number;
	elapsed_days: number;
	scheduled_days: number;
	reps: number;
	lapses: number;
	learning_steps: number;
	state: FsrsState;
	last_review: number | null;
}

export interface FsrsSettings {
	retention?: number;
	learningSteps?: readonly number[];
	relearningSteps?: readonly number[];
	dayStart?: number;
}

export type MasterySourceType = "teach" | "practice" | "synthesis" | "flashcard";
export type MasteryGraphStatus = "linked" | "detached" | "local";

export interface MasteryProvenance {
	sourceType: MasterySourceType;
	chatId?: string;
	at: string;
}

export interface MasteryRecord {
	conceptId: string;
	graphStatus: MasteryGraphStatus;
	label: string;
	statement: string;
	schedule: FsrsSchedule;
	slipCount: number;
	lastOutcome: OutcomeClass | null;
	provenance: MasteryProvenance[];
	version: number;
}

export interface OneDayBurstOverride {
	studyDay: string;
	extraReviews: number;
}

export interface MasterySettings {
	desiredRetention: number;
	dailyReviewCap: number;
	dailyNewCap: number;
	dayStartHour: number;
	lowEnergyFloorCount: number;
	oneDayBurstOverride?: OneDayBurstOverride | null;
}

export const DEFAULT_MASTERY_SETTINGS: Readonly<MasterySettings> = Object.freeze({
	desiredRetention: 0.87,
	dailyReviewCap: 15,
	dailyNewCap: 2,
	dayStartHour: 4,
	lowEnergyFloorCount: 4,
	oneDayBurstOverride: null,
});

export type MasteryEventKind =
	| "review"
	| "detach"
	| "migrate_flashcard"
	| "settings_update";

export interface MasteryEvent {
	version: 1;
	requestId: string;
	kind: MasteryEventKind;
	conceptId?: string;
	sourceType?: MasterySourceType;
	chatId?: string;
	label?: string;
	statement?: string;
	graphStatus?: MasteryGraphStatus;
	rating?: FsrsRating;
	outcome?: OutcomeClass;
	atMs: number;
	scheduleSnapshot?: FsrsSchedule;
	settingsPatch?: Partial<MasterySettings>;
}

export interface MasteryStateSnapshot {
	version: 1;
	settings: MasterySettings;
	records: Record<string, MasteryRecord>;
	processedRequestIds: Record<string, number>;
	migrations: Record<string, string>;
	updatedAt: string;
}

export const FSRS6_WEIGHTS: readonly number[] = Object.freeze([
	0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194,
	0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629,
	1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542,
]);

const MINUTE = 60_000;
const DAY = 86_400_000;

const clamp = (v: number, min: number, max: number): number => Math.min(Math.max(v, min), max);
const round8 = (v: number): number => +v.toFixed(8);

const DECAY = -FSRS6_WEIGHTS[20]!;
const FACTOR = round8(Math.exp(Math.pow(DECAY, -1) * Math.log(0.9)) - 1);

function assertTimestamp(nowMs: number): number {
	if (!Number.isFinite(nowMs) || !Number.isFinite(new Date(nowMs).getTime())) {
		throw new RangeError("Expected a finite epoch-millisecond timestamp");
	}
	return nowMs;
}

export function fsrsDayBounds(nowMs: number, startHour = 4): { start: number; end: number } {
	assertTimestamp(nowMs);
	if (!Number.isInteger(startHour) || startHour < 0 || startHour > 23) {
		throw new RangeError("dayStart must be an integer from 0 to 23");
	}
	const start = new Date(nowMs);
	start.setHours(startHour, 0, 0, 0);
	if (+start > nowMs) {
		start.setDate(start.getDate() - 1);
		start.setHours(startHour, 0, 0, 0);
	}
	const end = new Date(start);
	end.setDate(end.getDate() + 1);
	end.setHours(startHour, 0, 0, 0);
	return { start: +start, end: +end };
}

export function fsrsStudyDay(nowMs: number, startHour = 4): string {
	const date = new Date(fsrsDayBounds(nowMs, startHour).start);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function ordinal(nowMs: number, startHour: number): number {
	const date = new Date(fsrsDayBounds(nowMs, startHour).start);
	return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY;
}

function reviewDue(nowMs: number, days: number, dayStart: number): number {
	const date = new Date(fsrsDayBounds(nowMs, dayStart).start);
	date.setDate(date.getDate() + days);
	date.setHours(dayStart, 0, 0, 0);
	return +date;
}

export function fsrsRetentionModifier(retention: number): number {
	if (!Number.isFinite(retention) || retention <= 0 || retention > 1) {
		throw new RangeError("retention must be in (0, 1]");
	}
	return round8((Math.pow(retention, 1 / DECAY) - 1) / FACTOR);
}

interface ResolvedFsrsOptions {
	learningSteps: readonly number[];
	relearningSteps: readonly number[];
	dayStart: number;
	modifier: number;
}

function resolveFsrsOptions(settings: FsrsSettings = {}): ResolvedFsrsOptions {
	const retention = settings.retention ?? 0.9;
	if (!Number.isFinite(retention) || retention <= 0 || retention > 1) {
		throw new RangeError("retention must be in (0, 1]");
	}
	const learningSteps = settings.learningSteps ?? [1, 10];
	const relearningSteps = settings.relearningSteps ?? [10];
	for (const steps of [learningSteps, relearningSteps]) {
		if (!Array.isArray(steps) || steps.some((step) => !Number.isFinite(step) || step <= 0)) {
			throw new RangeError("Learning steps must be arrays of positive minutes");
		}
	}
	const dayStart = settings.dayStart ?? 4;
	fsrsDayBounds(0, dayStart);
	return {
		learningSteps,
		relearningSteps,
		dayStart,
		modifier: fsrsRetentionModifier(retention),
	};
}

export function createFsrsSchedule(nowMs: number): FsrsSchedule {
	return {
		due: assertTimestamp(nowMs),
		stability: 0,
		difficulty: 0,
		elapsed_days: 0,
		scheduled_days: 0,
		reps: 0,
		lapses: 0,
		learning_steps: 0,
		state: 0,
		last_review: null,
	};
}

function initDifficulty(rating: FsrsRating): number {
	return round8(FSRS6_WEIGHTS[4]! - Math.exp((rating - 1) * FSRS6_WEIGHTS[5]!) + 1);
}

function nextDifficulty(difficulty: number, rating: FsrsRating): number {
	const delta = round8((-FSRS6_WEIGHTS[6]! * (rating - 3) * (10 - difficulty)) / 9);
	return clamp(
		round8(FSRS6_WEIGHTS[7]! * initDifficulty(4) + (1 - FSRS6_WEIGHTS[7]!) * (difficulty + delta)),
		1,
		10,
	);
}

function shortStability(stability: number, rating: FsrsRating): number {
	const increase =
		Math.pow(stability, -FSRS6_WEIGHTS[19]!) *
		Math.exp(FSRS6_WEIGHTS[17]! * (rating - 3 + FSRS6_WEIGHTS[18]!));
	return round8(clamp(stability * (rating >= 3 ? Math.max(increase, 1) : increase), 0.001, 36500));
}

function reviewStability(schedule: FsrsSchedule, rating: FsrsRating, elapsed: number): number {
	const { difficulty: d, stability: s } = schedule;
	const r = round8(Math.pow(1 + (FACTOR * elapsed) / s, DECAY));
	if (rating === 1) {
		const forgotten = round8(
			clamp(
				FSRS6_WEIGHTS[11]! *
					Math.pow(d, -FSRS6_WEIGHTS[12]!) *
					(Math.pow(s + 1, FSRS6_WEIGHTS[13]!) - 1) *
					Math.exp((1 - r) * FSRS6_WEIGHTS[14]!),
				0.001,
				36500,
			),
		);
		return clamp(round8(s / Math.exp(FSRS6_WEIGHTS[17]! * FSRS6_WEIGHTS[18]!)), 0.001, forgotten);
	}
	const hard = rating === 2 ? FSRS6_WEIGHTS[15]! : 1;
	const easy = rating === 4 ? FSRS6_WEIGHTS[16]! : 1;
	return round8(
		clamp(
			s *
				(1 +
					Math.exp(FSRS6_WEIGHTS[8]!) *
						(11 - d) *
						Math.pow(s, -FSRS6_WEIGHTS[9]!) *
						(Math.exp((1 - r) * FSRS6_WEIGHTS[10]!) - 1) *
						hard *
						easy),
			0.001,
			36500,
		),
	);
}

function intervalDays(stability: number, options: ResolvedFsrsOptions): number {
	return clamp(Math.round(stability * options.modifier), 1, 36500);
}

function learningInfo(
	schedule: FsrsSchedule,
	rating: FsrsRating,
	options: ResolvedFsrsOptions,
): { minutes: number; step: number } {
	const steps =
		schedule.state === 2 || schedule.state === 3 ? options.relearningSteps : options.learningSteps;
	const step = schedule.learning_steps || 0;
	if (steps.length === 0 || step >= steps.length) return { minutes: 0, step: 0 };
	if (schedule.state === 2) return { minutes: steps[step]!, step: 0 };
	if (rating === 1) return { minutes: steps[0]!, step: 0 };
	if (rating === 2) {
		return {
			minutes: Math.round(steps.length === 1 ? steps[0]! * 1.5 : (steps[0]! + steps[1]!) / 2),
			step,
		};
	}
	if (rating === 3 && steps[step + 1] !== undefined) {
		return { minutes: Math.round(steps[step + 1]!), step: step + 1 };
	}
	return { minutes: 0, step: 0 };
}

function applySteps(
	next: FsrsSchedule,
	previous: FsrsSchedule,
	rating: FsrsRating,
	nowMs: number,
	options: ResolvedFsrsOptions,
): void {
	const { minutes, step } = learningInfo(previous, rating, options);
	if (minutes > 0) {
		next.learning_steps = step;
		next.scheduled_days = Math.floor(minutes / 1440);
		next.state = minutes < 1440 ? (previous.state === 2 ? 3 : ((previous.state || 1) as FsrsState)) : 2;
		next.due = nowMs + Math.round(minutes) * MINUTE;
	} else {
		next.learning_steps = 0;
		next.state = 2;
		next.scheduled_days = intervalDays(next.stability, options);
		next.due = reviewDue(nowMs, next.scheduled_days, options.dayStart);
	}
}

export function fsrsElapsedDays(schedule: FsrsSchedule, nowMs: number, dayStart = 4): number {
	assertTimestamp(nowMs);
	if (schedule.state === 0 || schedule.last_review == null) return 0;
	return Math.max(0, ordinal(nowMs, dayStart) - ordinal(schedule.last_review, dayStart));
}

export function fsrsRetrievability(schedule: FsrsSchedule, nowMs: number, dayStart = 4): number {
	assertTimestamp(nowMs);
	if (schedule.state === 0 || schedule.stability <= 0 || schedule.last_review == null) return 0;
	const elapsed = fsrsElapsedDays(schedule, nowMs, dayStart);
	return round8(Math.pow(1 + (FACTOR * elapsed) / schedule.stability, DECAY));
}

export function rateFsrsSchedule(
	inputSchedule: FsrsSchedule,
	rating: FsrsRating,
	nowMs: number,
	settings: FsrsSettings = {},
): FsrsSchedule {
	assertTimestamp(nowMs);
	if (!Number.isInteger(rating) || rating < 1 || rating > 4) {
		throw new RangeError("rating must be 1–4");
	}
	if (
		!inputSchedule ||
		!Number.isInteger(inputSchedule.state) ||
		inputSchedule.state < 0 ||
		inputSchedule.state > 3
	) {
		throw new RangeError("Invalid schedule state");
	}
	const options = resolveFsrsOptions(settings);
	let schedule = inputSchedule;
	const steps =
		schedule.state === 2 || schedule.state === 3 ? options.relearningSteps : options.learningSteps;
	if (steps.length > 0 && schedule.learning_steps >= steps.length) {
		schedule = { ...schedule, learning_steps: steps.length - 1 };
	}
	const elapsed =
		schedule.state === 0 || schedule.last_review == null
			? 0
			: Math.max(0, ordinal(nowMs, options.dayStart) - ordinal(schedule.last_review, options.dayStart));
	const next: FsrsSchedule = {
		...schedule,
		elapsed_days: elapsed,
		reps: schedule.reps + 1,
		last_review: nowMs,
	};
	if (schedule.state === 0) {
		next.stability = Math.max(FSRS6_WEIGHTS[rating - 1]!, 0.1);
		next.difficulty = clamp(initDifficulty(rating), 1, 10);
	} else {
		next.difficulty = nextDifficulty(schedule.difficulty, rating);
		next.stability =
			schedule.state === 2
				? reviewStability(schedule, rating, elapsed)
				: shortStability(schedule.stability, rating);
	}
	if (schedule.state !== 2 || rating === 1) {
		if (schedule.state === 2) next.lapses += 1;
		applySteps(next, schedule, rating, nowMs, options);
	} else {
		const hard = Math.min(
			intervalDays(reviewStability(schedule, 2, elapsed), options),
			intervalDays(reviewStability(schedule, 3, elapsed), options),
		);
		const good = Math.max(intervalDays(reviewStability(schedule, 3, elapsed), options), hard + 1);
		const easy = Math.max(intervalDays(reviewStability(schedule, 4, elapsed), options), good + 1);
		const intervalsByRating: Record<2 | 3 | 4, number> = { 2: hard, 3: good, 4: easy };
		next.scheduled_days = intervalsByRating[rating];
		next.state = 2;
		next.learning_steps = 0;
		next.due = reviewDue(nowMs, next.scheduled_days, options.dayStart);
	}
	if (next.state === 2) {
		next.dueDay = fsrsStudyDay(next.due, options.dayStart);
	} else {
		delete next.dueDay;
	}
	return next;
}

export function previewFsrsSchedule(
	schedule: FsrsSchedule,
	nowMs: number,
	settings: FsrsSettings = {},
): Record<FsrsRating, FsrsSchedule> {
	return {
		1: rateFsrsSchedule(schedule, 1, nowMs, settings),
		2: rateFsrsSchedule(schedule, 2, nowMs, settings),
		3: rateFsrsSchedule(schedule, 3, nowMs, settings),
		4: rateFsrsSchedule(schedule, 4, nowMs, settings),
	};
}

export function isFsrsDue(schedule: FsrsSchedule, nowMs: number, startHour = 4): boolean {
	const today = fsrsStudyDay(nowMs, startHour);
	if (schedule.state === 2 && schedule.dueDay) return today >= schedule.dueDay;
	return schedule.due <= nowMs;
}
