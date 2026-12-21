"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PauseIcon, PlayIcon, TimerIcon, WrapTextIcon } from "lucide-react";
import {
	computeMissionClock,
	formatMissionRemaining,
	MISSION_DURATION_15_MIN_MS,
	MISSION_DURATION_20_MIN_MS,
	type MissionDurationMs,
	type MissionState,
} from "@/src/core";

export interface MissionClockProps {
	chatId: string;
	enabled: boolean;
	fallbackPrompt?: string;
	mission: MissionState | null;
	onMissionChange: (mission: MissionState | null) => void;
}

export function MissionClock({
	chatId,
	enabled,
	fallbackPrompt,
	mission,
	onMissionChange,
}: MissionClockProps) {
	const [nowMs, setNowMs] = useState<number>(() => Date.now());
	const [targetDraft, setTargetDraft] = useState("");
	const [durationMs, setDurationMs] = useState<MissionDurationMs>(MISSION_DURATION_15_MIN_MS);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const fetchMission = useCallback(async () => {
		try {
			const res = await fetch(`/api/missions/${encodeURIComponent(chatId)}`, { cache: "no-store" });
			if (!res.ok) return;
			const data = (await res.json()) as { mission: MissionState | null };
			onMissionChange(data.mission ?? null);
		} catch {
			// Best-effort sync; keep last known state until next poll/event.
		}
	}, [chatId, onMissionChange]);

	useEffect(() => {
		if (!enabled) return;
		void fetchMission();
	}, [enabled, fetchMission]);

	useEffect(() => {
		if (!enabled || !mission) return;
		if (mission.phase === "completed" || mission.phase === "deferred") return;
		const timer = window.setInterval(() => {
			setNowMs(Date.now());
		}, 1000);
		return () => window.clearInterval(timer);
	}, [enabled, mission]);

	const view = useMemo(
		() => (mission ? computeMissionClock(mission, nowMs) : null),
		[mission, nowMs],
	);

	// When client tick crosses T=0, synchronize authoritative lock with server once.
	useEffect(() => {
		if (!enabled || !mission || !view) return;
		if (view.phase === "synthesis_locked" && mission.phase !== "synthesis_locked") {
			void fetchMission();
		}
	}, [enabled, mission, view, fetchMission]);

	if (!enabled) return null;

	const postAction = async (body: Record<string, unknown>) => {
		setBusy(true);
		setError(null);
		try {
			const res = await fetch(`/api/missions/${encodeURIComponent(chatId)}`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			});
			const data = (await res.json()) as { mission?: MissionState; error?: string };
			if (!res.ok) {
				setError(data.error ?? "Mission update failed.");
				return;
			}
			if (data.mission) {
				setNowMs(Date.now());
				onMissionChange(data.mission);
			}
		} catch {
			setError("Unable to reach mission clock.");
		} finally {
			setBusy(false);
		}
	};

	const activeRunning =
		mission && view && (view.phase === "active" || view.phase === "wrap_warning" || view.phase === "synthesis_locked");

	if (!activeRunning) {
		return (
			<div data-testid="mission-clock-idle" className="lh-no-drag flex shrink-0 items-center gap-1.5">
				<input
					type="text"
					value={targetDraft}
					onChange={(e) => setTargetDraft(e.target.value)}
					placeholder={fallbackPrompt ? `Target: ${fallbackPrompt.slice(0, 28)}` : "1-line mission target"}
					aria-label="Mission target"
					className="h-6 w-36 rounded border border-border bg-background px-2 text-xs text-foreground outline-none focus:border-primary"
				/>
				<select
					aria-label="Mission duration"
					value={durationMs}
					onChange={(e) => setDurationMs(Number(e.target.value) as MissionDurationMs)}
					className="h-6 rounded border border-border bg-background px-1 text-xs text-foreground"
				>
					<option value={MISSION_DURATION_15_MIN_MS}>15m</option>
					<option value={MISSION_DURATION_20_MIN_MS}>20m</option>
				</select>
				<button
					type="button"
					disabled={busy}
					onClick={() =>
						void postAction({
							action: "start",
							targetText: targetDraft,
							fallbackPrompt,
							durationMs,
						})
					}
					className="flex h-6 cursor-pointer items-center gap-1 rounded-full border border-border px-2 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-50"
				>
					<TimerIcon className="size-3" aria-hidden />
					Start
				</button>
				{error && (
					<span role="alert" className="text-xs text-destructive">
						{error}
					</span>
				)}
			</div>
		);
	}

	return (
		<div
			data-testid="mission-clock"
			data-mission-phase={view.phase}
			className={`lh-no-drag flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
				view.phase === "synthesis_locked"
					? "border-destructive/60 bg-destructive/10 text-destructive"
					: view.wrapWarning
						? "border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-300"
						: "border-border bg-card text-foreground"
			}`}
			title={mission.targetText}
		>
			<TimerIcon className="size-3 shrink-0" aria-hidden />
			<span data-testid="mission-remaining" className="font-mono tabular-nums">
				{formatMissionRemaining(view.remainingMs)}
			</span>
			{view.wrapWarning && (
				<span data-testid="mission-wrap-warning" className="text-[10px] uppercase tracking-wide">
					Wrap soon
				</span>
			)}
			{view.phase === "synthesis_locked" ? (
				<span data-testid="mission-locked-label" className="text-[10px] uppercase tracking-wide">
					Recall Gate
				</span>
			) : (
				<>
					<button
						type="button"
						disabled={busy}
						aria-label={view.isPaused ? "Resume mission" : "Pause mission"}
						onClick={() => void postAction({ action: view.isPaused ? "resume" : "pause" })}
						className="cursor-pointer rounded p-0.5 hover:bg-accent disabled:opacity-50"
					>
						{view.isPaused ? <PlayIcon className="size-3" /> : <PauseIcon className="size-3" />}
					</button>
					<button
						type="button"
						disabled={busy}
						onClick={() => void postAction({ action: "wrap" })}
						className="flex cursor-pointer items-center gap-0.5 rounded px-1 text-[10px] uppercase tracking-wide hover:bg-accent disabled:opacity-50"
					>
						<WrapTextIcon className="size-3" aria-hidden />
						Wrap &amp; Recall
					</button>
				</>
			)}
		</div>
	);
}
