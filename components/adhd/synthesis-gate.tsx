"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2Icon, EyeOffIcon, SparklesIcon, XCircleIcon } from "lucide-react";
import {
	computeSynthesisRemainingMs,
	formatMissionRemaining,
	resolveSynthesisSttAvailability,
	type LocalSttStatus,
	type MissionState,
	type SynthesisDiffResult,
	type SynthesisInputMode,
} from "@/src/core";
import { DictationBar, joinDictation, useDictation } from "@/components/dictation";

export interface SynthesisGateProps {
	chatId: string;
	mission: MissionState;
	planNodeLabels?: readonly string[];
	onMissionChange: (mission: MissionState) => void;
	onCloseDiff?: () => void;
}

export function SynthesisGate({
	chatId,
	mission,
	planNodeLabels = [],
	onMissionChange,
	onCloseDiff,
}: SynthesisGateProps) {
	const [nowMs, setNowMs] = useState<number>(() => Date.now());
	const [recallText, setRecallText] = useState(mission.synthesis?.recallText ?? "");
	const [usedText, setUsedText] = useState(false);
	const [usedStt, setUsedStt] = useState(false);
	const [lastSttTranscript, setLastSttTranscript] = useState<string | null | undefined>(undefined);
	const [sttStatus, setSttStatus] = useState<LocalSttStatus | null>(null);
	const [diff, setDiff] = useState<SynthesisDiffResult | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		void (async () => {
			try {
				const res = await fetch("/api/stt/local", { cache: "no-store" });
				if (!res.ok) return;
				const data = (await res.json()) as LocalSttStatus;
				if (!cancelled) setSttStatus(data);
			} catch {
				if (!cancelled) setSttStatus(null);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (mission.phase !== "synthesis_locked") return;
		const id = window.setInterval(() => setNowMs(Date.now()), 1000);
		return () => window.clearInterval(id);
	}, [mission.phase]);

	const appendDictation = useCallback((spoken: string) => {
		setLastSttTranscript(spoken);
		if (spoken.trim().length > 0) {
			setUsedStt(true);
			setRecallText((prev) => joinDictation(prev, spoken));
		}
	}, []);

	const dictation = useDictation({
		append: appendDictation,
		destination: "explicit",
		disabled: mission.phase !== "synthesis_locked",
	});

	const sttAvailability = useMemo(
		() => resolveSynthesisSttAvailability(sttStatus, lastSttTranscript),
		[sttStatus, lastSttTranscript],
	);

	const remainingMs = computeSynthesisRemainingMs(mission, nowMs);
	const inputMode: SynthesisInputMode =
		usedStt && usedText ? "mixed" : usedStt ? "stt" : "text";

	const submitRecall = async () => {
		setBusy(true);
		setError(null);
		try {
			const res = await fetch(`/api/missions/${encodeURIComponent(chatId)}`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "submit_synthesis",
					recallText,
					inputMode,
					planNodeLabels,
				}),
			});
			const data = (await res.json()) as {
				mission?: MissionState;
				diff?: SynthesisDiffResult;
				error?: string;
			};
			if (!res.ok) {
				setError(data.error ?? "Could not submit synthesis.");
				return;
			}
			if (data.diff) setDiff(data.diff);
			if (data.mission) onMissionChange(data.mission);
		} catch {
			setError("Unable to submit synthesis recall.");
		} finally {
			setBusy(false);
		}
	};

	const deferGate = async () => {
		setBusy(true);
		setError(null);
		try {
			const res = await fetch(`/api/missions/${encodeURIComponent(chatId)}`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "defer_synthesis" }),
			});
			const data = (await res.json()) as { mission?: MissionState; error?: string };
			if (!res.ok) {
				setError(data.error ?? "Could not defer synthesis.");
				return;
			}
			if (data.mission) onMissionChange(data.mission);
		} catch {
			setError("Unable to defer synthesis gate.");
		} finally {
			setBusy(false);
		}
	};

	const confirmMastery = async () => {
		setBusy(true);
		setError(null);
		try {
			const res = await fetch(`/api/missions/${encodeURIComponent(chatId)}`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "confirm_mastery",
					conceptIds: diff?.missedConceptIds ?? mission.synthesis?.missedConceptIds ?? [],
				}),
			});
			const data = (await res.json()) as { mission?: MissionState; error?: string };
			if (!res.ok) {
				setError(data.error ?? "Could not schedule missed concepts.");
				return;
			}
			if (data.mission) onMissionChange(data.mission);
			onCloseDiff?.();
		} catch {
			setError("Unable to confirm mastery scheduling.");
		} finally {
			setBusy(false);
		}
	};

	if (mission.phase === "completed" && diff) {
		return (
			<section
				data-testid="synthesis-diff-view"
				aria-label="Synthesis recall diff"
				className="absolute inset-0 z-40 flex items-center justify-center bg-background/95 p-6 backdrop-blur-sm"
			>
				<div className="flex max-h-full w-full max-w-2xl flex-col gap-4 overflow-y-auto rounded-lg border border-border bg-card p-5 shadow-lg">
					<div className="flex items-center justify-between gap-2">
						<div>
							<h2 className="text-base font-semibold text-foreground">Whole-Concept Recall Diff</h2>
							<p className="text-xs text-muted-foreground">
								Deterministic KG proposition match (self-check recommended for semantic nuance).
							</p>
						</div>
						<button
							type="button"
							onClick={onCloseDiff}
							className="cursor-pointer rounded border border-border px-2.5 py-1 text-xs hover:bg-accent"
						>
							Return to lesson
						</button>
					</div>

					{diff.fallbackNotice && (
						<div data-testid="synthesis-fallback-notice" className="rounded border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
							<p>{diff.fallbackNotice}</p>
							{diff.planNodeLabels.length > 0 && (
								<ul data-testid="synthesis-plan-labels" className="mt-2 list-disc space-y-0.5 pl-4 text-foreground">
									{diff.planNodeLabels.map((label) => (
										<li key={label}>{label}</li>
									))}
								</ul>
							)}
						</div>
					)}

					<div className="grid gap-3 md:grid-cols-2">
						<div className="rounded border border-emerald-500/30 bg-emerald-500/5 p-3">
							<div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
								<CheckCircle2Icon className="size-3.5" aria-hidden />
								Recalled ({diff.matched.length})
							</div>
							<ul className="space-y-1.5 text-xs">
								{diff.matched.map((item) => (
									<li key={item.id}>
										<span className="font-medium text-foreground">{item.name}:</span>{" "}
										<span className="text-muted-foreground">{item.statement}</span>
									</li>
								))}
								{diff.matched.length === 0 && (
									<li className="text-muted-foreground">None matched deterministically.</li>
								)}
							</ul>
						</div>

						<div className="rounded border border-amber-500/30 bg-amber-500/5 p-3">
							<div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
								<XCircleIcon className="size-3.5" aria-hidden />
								Missed ({diff.missed.length})
							</div>
							<ul className="space-y-1.5 text-xs">
								{diff.missed.map((item) => (
									<li key={item.id}>
										<span className="font-medium text-foreground">{item.name}:</span>{" "}
										<span className="text-muted-foreground">{item.statement}</span>
									</li>
								))}
								{diff.missed.length === 0 && (
									<li className="text-muted-foreground">No missed propositions detected.</li>
								)}
							</ul>
						</div>
					</div>

					{diff.missed.length > 0 && !mission.synthesis?.promotedToMastery && (
						<div className="flex items-center justify-end gap-2">
							<button
								type="button"
								disabled={busy}
								onClick={() => void confirmMastery()}
								className="flex cursor-pointer items-center gap-1.5 rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
							>
								<SparklesIcon className="size-3.5" aria-hidden />
								Schedule {diff.missed.length} missed concept{diff.missed.length === 1 ? "" : "s"} in Mastery
							</button>
						</div>
					)}
					{error && <p role="alert" className="text-xs text-destructive">{error}</p>}
				</div>
			</section>
		);
	}

	if (mission.phase !== "synthesis_locked") return null;

	return (
		<section
			data-testid="synthesis-gate-overlay"
			aria-label="Screen-off synthesis gate"
			className="absolute inset-0 z-40 flex items-center justify-center bg-background/95 p-6 backdrop-blur-md"
		>
			<div className="flex w-full max-w-xl flex-col gap-3 rounded-lg border border-border bg-card p-5 shadow-lg">
				<div className="flex items-center justify-between gap-2">
					<div className="flex items-center gap-2">
						<EyeOffIcon className="size-4 text-primary" aria-hidden />
						<h2 className="text-base font-semibold text-foreground">
							Screen-Off 3-Minute Recall Gate
						</h2>
					</div>
					<span
						data-testid="synthesis-timer"
						className="rounded-full border border-border px-2 py-0.5 font-mono text-xs tabular-nums text-foreground"
					>
						{formatMissionRemaining(remainingMs)}
					</span>
				</div>

				<p className="text-xs text-muted-foreground">
					Transcript is veiled. Explain the core mechanism for{" "}
					<span className="font-medium text-foreground">{mission.targetText}</span> from memory before peeking.
				</p>

				{sttAvailability.notice && (
					<p
						data-testid="synthesis-stt-notice"
						className="rounded border border-border bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground"
					>
						{sttAvailability.notice}
					</p>
				)}

				<textarea
					data-testid="synthesis-recall-input"
					value={recallText}
					onChange={(e) => {
						setUsedText(true);
						setRecallText(e.target.value);
					}}
					rows={6}
					placeholder="Summarize the key invariant, failure mode, and why it works — in your own words..."
					className="w-full resize-y rounded border border-border bg-background p-3 text-sm text-foreground outline-none focus:border-primary"
				/>

				<div className="flex flex-wrap items-center justify-between gap-2">
					<div className="flex items-center gap-2">
						{sttAvailability.canDictate && (
							<DictationBar dictation={dictation} disabled={busy} />
						)}
					</div>
					<div className="flex items-center gap-2">
						<button
							type="button"
							data-testid="synthesis-defer-button"
							disabled={busy}
							onClick={() => void deferGate()}
							className="cursor-pointer rounded border border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
						>
							Defer &amp; unlock
						</button>
						<button
							type="button"
							data-testid="synthesis-submit-button"
							disabled={busy || recallText.trim().length === 0}
							onClick={() => void submitRecall()}
							className="cursor-pointer rounded bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
						>
							Submit recall
						</button>
					</div>
				</div>

				{error && (
					<p role="alert" className="text-xs text-destructive">
						{error}
					</p>
				)}
			</div>
		</section>
	);
}
