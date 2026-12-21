/**
 * ADHD Retention Envelope, Daily Caps, Missed-Week Catch-Up Queue &
 * 5-Minute Low-Energy Floor (SPEC.md §4.3, REQ-009, REQ-010, REQ-011).
 *
 * Pure core module: zero I/O, zero FS/network, zero implicit clock (`nowMs`
 * is explicitly injected everywhere).
 */

import {
	DEFAULT_MASTERY_SETTINGS,
	fsrsElapsedDays,
	fsrsRetentionModifier,
	fsrsRetrievability,
	fsrsStudyDay,
	isFsrsDue,
	type MasteryRecord,
	type MasterySettings,
	type OneDayBurstOverride,
} from "./fsrs6.ts";

export const RETENTION_MIN = 0.70;
export const RETENTION_MAX = 0.99;
export const ADHD_RETENTION_MIN = 0.85;
export const ADHD_RETENTION_MAX = 0.88;
export const RETENTION_BURNOUT_WARN_THRESHOLD = 0.93;
export const DAILY_CAP_MIN = 1;
export const DAILY_CAP_MAX = 100;
export const LOW_ENERGY_FLOOR_MIN = 3;
export const LOW_ENERGY_FLOOR_MAX = 5;
export const LOW_ENERGY_MIN_RETRIEVABILITY = 0.75;

export type RetentionZone = "low" | "sustainable" | "elevated" | "burnout_cliff";

export interface RetentionGuardrail {
	retention: number;
	zone: RetentionZone;
	/** Relative review workload multiplier vs standard 0.90 baseline (inverse FSRS-6 interval ratio). */
	workloadMultiplier: number;
	warning: string | null;
}

export type SettingsValidationResult =
	| { ok: true; settings: MasterySettings; guardrail: RetentionGuardrail }
	| { ok: false; status: 400; error: string };

export type QueueMode = "normal" | "floor";
export type ResolvedQueueMode = "empty" | "normal" | "catch_up" | "floor";

export interface QueuedMasteryItem {
	record: MasteryRecord;
	kind: "review" | "new";
	retrievability: number;
	elapsedDays: number;
	overdueDays: number;
	lapseRisk: number;
}

export interface SelectDailyQueueOptions {
	mode?: QueueMode;
	reviewedTodayCount?: number;
	introducedTodayCount?: number;
}

export interface DailyQueueResult {
	mode: ResolvedQueueMode;
	items: QueuedMasteryItem[];
	calmDisplayLabel: string;
	totalDueHidden: number;
	catchUpDays: number;
	effectiveReviewCap: number;
	burstActive: boolean;
	studyDay: string;
	suggestion?: string;
}

const STUDY_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Computes exact FSRS-6 workload multiplier relative to the 0.90 retention baseline.
 * Because scheduled interval scales linearly with `fsrsRetentionModifier(R)` (which equals
 * 1.0 at R = 0.90), steady-state review workload scales as `1 / fsrsRetentionModifier(R)`.
 * At R = 0.95 (FSRS-6 w20 = 0.1542), this yields ~2.48x (>= 2.17x burnout cliff).
 */
export function computeRetentionWorkloadMultiplier(retention: number): number {
	const modifier = fsrsRetentionModifier(retention);
	if (modifier <= 0) return Infinity;
	return +(1 / modifier).toFixed(2);
}

export function evaluateRetentionGuardrail(retention: number): RetentionGuardrail {
	const workloadMultiplier = computeRetentionWorkloadMultiplier(retention);
	if (retention >= RETENTION_BURNOUT_WARN_THRESHOLD) {
		return {
			retention,
			zone: "burnout_cliff",
			workloadMultiplier,
			warning: `Burnout cliff warning: desiredRetention=${retention.toFixed(2)} increases review workload by ${workloadMultiplier.toFixed(2)}x relative to 0.90. Recommended ADHD sustainable zone is ${ADHD_RETENTION_MIN.toFixed(2)}–${ADHD_RETENTION_MAX.toFixed(2)}.`,
		};
	}
	if (retention > ADHD_RETENTION_MAX) {
		return {
			retention,
			zone: "elevated",
			workloadMultiplier,
			warning: null,
		};
	}
	if (retention >= ADHD_RETENTION_MIN) {
		return {
			retention,
			zone: "sustainable",
			workloadMultiplier,
			warning: null,
		};
	}
	return {
		retention,
		zone: "low",
		workloadMultiplier,
		warning: null,
	};
}

export function validateMasterySettingsPatch(
	patch: Record<string, unknown>,
	current: MasterySettings = { ...DEFAULT_MASTERY_SETTINGS },
): SettingsValidationResult {
	if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
		return { ok: false, status: 400, error: "Settings payload must be a JSON object." };
	}

	const next: MasterySettings = { ...current };

	if (patch.desiredRetention !== undefined) {
		if (
			typeof patch.desiredRetention !== "number" ||
			!Number.isFinite(patch.desiredRetention) ||
			patch.desiredRetention < RETENTION_MIN ||
			patch.desiredRetention > RETENTION_MAX
		) {
			return {
				ok: false,
				status: 400,
				error: `desiredRetention must be between ${RETENTION_MIN} and ${RETENTION_MAX}.`,
			};
		}
		next.desiredRetention = patch.desiredRetention;
	}

	if (patch.dailyReviewCap !== undefined) {
		if (
			typeof patch.dailyReviewCap !== "number" ||
			!Number.isInteger(patch.dailyReviewCap) ||
			patch.dailyReviewCap < DAILY_CAP_MIN ||
			patch.dailyReviewCap > DAILY_CAP_MAX
		) {
			return {
				ok: false,
				status: 400,
				error: `dailyReviewCap must be an integer between ${DAILY_CAP_MIN} and ${DAILY_CAP_MAX}.`,
			};
		}
		next.dailyReviewCap = patch.dailyReviewCap;
	}

	if (patch.dailyNewCap !== undefined) {
		if (
			typeof patch.dailyNewCap !== "number" ||
			!Number.isInteger(patch.dailyNewCap) ||
			patch.dailyNewCap < DAILY_CAP_MIN ||
			patch.dailyNewCap > DAILY_CAP_MAX
		) {
			return {
				ok: false,
				status: 400,
				error: `dailyNewCap must be an integer between ${DAILY_CAP_MIN} and ${DAILY_CAP_MAX}.`,
			};
		}
		next.dailyNewCap = patch.dailyNewCap;
	}

	if (patch.dayStartHour !== undefined) {
		if (
			typeof patch.dayStartHour !== "number" ||
			!Number.isInteger(patch.dayStartHour) ||
			patch.dayStartHour < 0 ||
			patch.dayStartHour > 23
		) {
			return {
				ok: false,
				status: 400,
				error: "dayStartHour must be an integer between 0 and 23.",
			};
		}
		next.dayStartHour = patch.dayStartHour;
	}

	if (patch.lowEnergyFloorCount !== undefined) {
		if (
			typeof patch.lowEnergyFloorCount !== "number" ||
			!Number.isInteger(patch.lowEnergyFloorCount) ||
			patch.lowEnergyFloorCount < LOW_ENERGY_FLOOR_MIN ||
			patch.lowEnergyFloorCount > LOW_ENERGY_FLOOR_MAX
		) {
			return {
				ok: false,
				status: 400,
				error: `lowEnergyFloorCount must be an integer between ${LOW_ENERGY_FLOOR_MIN} and ${LOW_ENERGY_FLOOR_MAX}.`,
			};
		}
		next.lowEnergyFloorCount = patch.lowEnergyFloorCount;
	}

	if (patch.oneDayBurstOverride !== undefined) {
		if (patch.oneDayBurstOverride === null) {
			next.oneDayBurstOverride = null;
		} else if (
			typeof patch.oneDayBurstOverride === "object" &&
			!Array.isArray(patch.oneDayBurstOverride)
		) {
			const raw = patch.oneDayBurstOverride as Record<string, unknown>;
			if (
				typeof raw.studyDay !== "string" ||
				!STUDY_DAY_RE.test(raw.studyDay) ||
				typeof raw.extraReviews !== "number" ||
				!Number.isInteger(raw.extraReviews) ||
				raw.extraReviews < 1 ||
				raw.extraReviews > DAILY_CAP_MAX
			) {
				return {
					ok: false,
					status: 400,
					error: "oneDayBurstOverride must provide YYYY-MM-DD studyDay and integer extraReviews in [1, 100].",
				};
			}
			next.oneDayBurstOverride = {
				studyDay: raw.studyDay,
				extraReviews: raw.extraReviews,
			} satisfies OneDayBurstOverride;
		} else {
			return { ok: false, status: 400, error: "Invalid oneDayBurstOverride payload." };
		}
	}

	return {
		ok: true,
		settings: next,
		guardrail: evaluateRetentionGuardrail(next.desiredRetention),
	};
}

export function effectiveDailyReviewCap(
	settings: MasterySettings,
	nowMs: number,
): { cap: number; burstActive: boolean; studyDay: string } {
	const today = fsrsStudyDay(nowMs, settings.dayStartHour);
	const burst = settings.oneDayBurstOverride;
	if (burst && burst.studyDay === today && Number.isInteger(burst.extraReviews) && burst.extraReviews > 0) {
		return {
			cap: settings.dailyReviewCap + burst.extraReviews,
			burstActive: true,
			studyDay: today,
		};
	}
	return {
		cap: settings.dailyReviewCap,
		burstActive: false,
		studyDay: today,
	};
}

export function selectDailyQueue(
	records: readonly MasteryRecord[],
	settings: MasterySettings,
	nowMs: number,
	options: SelectDailyQueueOptions = {},
): DailyQueueResult {
	const requestedMode: QueueMode = options.mode ?? "normal";
	const reviewedTodayCount = Math.max(0, options.reviewedTodayCount ?? 0);
	const introducedTodayCount = Math.max(0, options.introducedTodayCount ?? 0);
	const { cap: effectiveCap, burstActive, studyDay } = effectiveDailyReviewCap(settings, nowMs);

	if (records.length === 0) {
		return {
			mode: "empty",
			items: [],
			calmDisplayLabel: "Today's 0",
			totalDueHidden: 0,
			catchUpDays: 0,
			effectiveReviewCap: effectiveCap,
			burstActive,
			studyDay,
			suggestion: "Start a 15-min Java/DSA mission",
		};
	}

	const dueReviews: QueuedMasteryItem[] = [];
	const allReviewed: QueuedMasteryItem[] = [];
	const newCards: QueuedMasteryItem[] = [];

	for (const record of records) {
		if (record.schedule.state === 0) {
			newCards.push({
				record,
				kind: "new",
				retrievability: 0,
				elapsedDays: 0,
				overdueDays: 0,
				lapseRisk: 0,
			});
			continue;
		}
		const retrievability = fsrsRetrievability(record.schedule, nowMs, settings.dayStartHour);
		const elapsedDays = fsrsElapsedDays(record.schedule, nowMs, settings.dayStartHour);
		const overdueDays = Math.max(0, elapsedDays - record.schedule.scheduled_days);
		const item: QueuedMasteryItem = {
			record,
			kind: "review",
			retrievability,
			elapsedDays,
			overdueDays,
			lapseRisk: +(1 - retrievability).toFixed(8),
		};
		allReviewed.push(item);
		if (isFsrsDue(record.schedule, nowMs, settings.dayStartHour)) {
			dueReviews.push(item);
		}
	}

	// 5-Minute Low-Energy Floor Mode (REQ-011):
	// Suppress new concepts (0 new), serve 3–5 high-retrievability (R >= 0.75) items.
	if (requestedMode === "floor") {
		const floorLimit = Math.min(
			LOW_ENERGY_FLOOR_MAX,
			Math.max(LOW_ENERGY_FLOOR_MIN, settings.lowEnergyFloorCount),
		);
		const eligible = allReviewed
			.filter((item) => item.retrievability >= LOW_ENERGY_MIN_RETRIEVABILITY)
			.sort(
				(a, b) =>
					b.retrievability - a.retrievability ||
					a.record.schedule.due - b.record.schedule.due ||
					a.record.conceptId.localeCompare(b.record.conceptId),
			)
			.slice(0, floorLimit);

		const catchUpDays =
			dueReviews.length === 0 ? 0 : Math.ceil(dueReviews.length / Math.max(1, settings.dailyReviewCap));

		return {
			mode: eligible.length === 0 ? "empty" : "floor",
			items: eligible,
			calmDisplayLabel: `5-Min Floor (${eligible.length})`,
			totalDueHidden: dueReviews.length,
			catchUpDays,
			effectiveReviewCap: effectiveCap,
			burstActive,
			studyDay,
		};
	}

	// Normal / Missed-Week Catch-Up Mode (REQ-009, REQ-010):
	// Prioritize highest lapse risk (lowest retrievability / lowest stability first).
	dueReviews.sort(
		(a, b) =>
			b.lapseRisk - a.lapseRisk ||
			a.record.schedule.stability - b.record.schedule.stability ||
			a.record.schedule.due - b.record.schedule.due ||
			a.record.conceptId.localeCompare(b.record.conceptId),
	);

	const reviewBudget = Math.max(0, effectiveCap - reviewedTodayCount);
	const selectedReviews = dueReviews.slice(0, reviewBudget);

	const remainingCap = Math.max(0, reviewBudget - selectedReviews.length);
	const newBudget = Math.max(0, settings.dailyNewCap - introducedTodayCount);
	const selectedNew =
		dueReviews.length > reviewBudget
			? []
			: newCards
					.sort((a, b) => a.record.conceptId.localeCompare(b.record.conceptId))
					.slice(0, Math.min(newBudget, remainingCap));

	const items = [...selectedReviews, ...selectedNew];
	const catchUpDays =
		dueReviews.length === 0 ? 0 : Math.ceil(dueReviews.length / Math.max(1, settings.dailyReviewCap));

	const resolvedMode: ResolvedQueueMode =
		items.length === 0
			? "empty"
			: dueReviews.length > effectiveCap
				? "catch_up"
				: "normal";

	return {
		mode: resolvedMode,
		items,
		calmDisplayLabel: `Today's ${items.length}`,
		totalDueHidden: dueReviews.length,
		catchUpDays,
		effectiveReviewCap: effectiveCap,
		burstActive,
		studyDay,
	};
}
