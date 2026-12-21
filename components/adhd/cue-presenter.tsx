"use client";

import type { ReactNode } from "react";
import { AlertTriangleIcon, CheckIcon, Columns2Icon, CrosshairIcon, PlusCircleIcon, ShieldCheckIcon, SparklesIcon, XIcon } from "lucide-react";
import {
	extractEarnedProofCheckpoint,
	parseAdhdCueMessage,
	validateDeceptiveOpener,
	validateEarnedProofCheckpoint,
	type AutonomyProposal,
	type EarnedProofCheckpoint,
	type JargonEntry,
	type MicroNoveltySuggestion,
} from "@/src/core";

export interface CuePresenterProps {
	text: string;
	splitLayout: boolean;
	glossedTerms?: readonly JargonEntry[];
	earnedProof?: EarnedProofCheckpoint | null;
	isOpenerTurn?: boolean;
	/** Preserves full Markdown/code-block/syntax-highlighting via MessageResponse. */
	renderMarkdown?: (markdown: string) => ReactNode;
}

/**
 * Renders ADHD cue tokens (`[TRAP CHECK]`, broken-token pinpoint, 1-line verdict
 * split layout, first-use jargon glosses, and 2-part earned-proof checkpoints)
 * while preserving full Markdown & code-block rendering via `renderMarkdown`.
 * When `splitLayout === false`, disables rigid card chrome cleanly (EV-09).
 */
export function CuePresenter({
	text,
	splitLayout,
	glossedTerms = [],
	earnedProof = null,
	isOpenerTurn = false,
	renderMarkdown,
}: CuePresenterProps) {
	const extracted = earnedProof ? { body: text, checkpoint: earnedProof } : extractEarnedProofCheckpoint(text);
	const effectiveProof = extracted.checkpoint;
	const parsed = parseAdhdCueMessage(extracted.body, { splitLayout });
	const proofValidation = effectiveProof ? validateEarnedProofCheckpoint(effectiveProof) : null;
	const openerFence = isOpenerTurn ? /```[a-zA-Z0-9_-]*\n[\s\S]*?\n```/.exec(extracted.body)?.[0] : undefined;
	const openerValidation = openerFence ? validateDeceptiveOpener(openerFence) : null;
	const renderBlock = (content: string) =>
		renderMarkdown ? renderMarkdown(content) : <span className="whitespace-pre-wrap">{content}</span>;

	return (
		<div
			data-testid="adhd-cue-presenter"
			data-split-layout={parsed.splitLayoutActive ? "on" : "off"}
			className="flex flex-col gap-2"
		>
			{parsed.splitLayoutActive ? (
				<div className="flex flex-col gap-2">
					{(parsed.hasTrapCheck || parsed.brokenTokens.length > 0) && (
						<div className="flex flex-wrap items-center gap-1.5">
							{parsed.hasTrapCheck && (
								<span
									data-testid="cue-trap-check"
									className="inline-flex items-center gap-1 rounded-full border border-amber-500/50 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300"
								>
									<AlertTriangleIcon className="size-3" aria-hidden />
									TRAP CHECK
								</span>
							)}
							{parsed.brokenTokens.map((token) => (
								<span
									key={token}
									data-testid="cue-broken-token"
									className="inline-flex items-center gap-1 rounded border border-destructive/40 bg-destructive/10 px-1.5 py-0.5 font-mono text-[11px] text-destructive"
								>
									<CrosshairIcon className="size-3" aria-hidden />
									{token}
								</span>
							))}
						</div>
					)}

					{parsed.verdictLine && (
						<div
							data-testid="cue-verdict"
							className="rounded border-l-2 border-primary bg-muted/40 px-3 py-1.5 text-sm font-medium text-foreground"
						>
							{renderBlock(parsed.verdictLine)}
						</div>
					)}

					{parsed.actionBlock && (
						<div
							data-testid="cue-action"
							className="rounded border border-border/70 bg-card px-3 py-2 text-sm text-foreground"
						>
							{renderBlock(parsed.actionBlock)}
						</div>
					)}
				</div>
			) : (
				<div data-testid="cue-plain-flow" className="text-sm text-foreground">
					{renderBlock(extracted.body)}
				</div>
			)}

			{openerValidation && !openerValidation.ok && (
				<p data-testid="cue-opener-cap-warning" className="text-[11px] text-amber-700 dark:text-amber-300">
					{openerValidation.reason}
				</p>
			)}

			{glossedTerms.length > 0 && (
				<aside
					data-testid="cue-jargon-glosses"
					aria-label="Plain-language term glosses"
					className="flex flex-wrap gap-1.5 text-xs text-muted-foreground"
				>
					{glossedTerms.map((entry) => (
						<span
							key={entry.term}
							className="rounded border border-border/60 bg-muted/30 px-2 py-0.5"
						>
							<strong className="text-foreground">{entry.term}:</strong> {entry.gloss}
						</span>
					))}
				</aside>
			)}

			{effectiveProof && proofValidation?.ok && (
				<section
					data-testid="earned-proof-checkpoint"
					aria-label="Earned proof checkpoint"
					className="rounded border border-emerald-500/40 bg-emerald-500/5 p-3 text-xs"
				>
					<div className="mb-1 flex items-center gap-1.5 font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
						<ShieldCheckIcon className="size-3.5" aria-hidden />
						Earned Proof
					</div>
					<p className="text-foreground">
						<strong>Proven:</strong> {effectiveProof.provenCapability}
					</p>
					<p className="mt-1 text-muted-foreground">
						<strong className="text-foreground">Real-code payoff:</strong> {effectiveProof.realCodePayoff}
					</p>
				</section>
			)}
		</div>
	);
}

export interface AdhdErgonomicsToolbarProps {
	splitLayout: boolean;
	onToggleSplitLayout: () => void;
	pendingProposals: readonly AutonomyProposal[];
	onResolveProposal: (id: string, decision: "confirm" | "reject") => void;
	onProposeTimerExtend?: () => void;
	noveltySuggestion?: MicroNoveltySuggestion | null;
}

/**
 * User-controlled split-layout toggle, controllable-autonomy confirmation bar
 * before lesson-map or timer mutations, and subtle 3-week micro-novelty cue.
 */
export function AdhdErgonomicsToolbar({
	splitLayout,
	onToggleSplitLayout,
	pendingProposals,
	onResolveProposal,
	onProposeTimerExtend,
	noveltySuggestion,
}: AdhdErgonomicsToolbarProps) {
	const openProposals = pendingProposals.filter((p) => p.status === "pending");

	return (
		<div data-testid="adhd-ergonomics-bar" className="flex flex-col gap-1.5 border-b border-border/60 bg-muted/20 px-4 py-1.5 text-xs">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex items-center gap-2">
					<button
						type="button"
						data-testid="split-layout-toggle"
						aria-pressed={splitLayout}
						onClick={onToggleSplitLayout}
						className="inline-flex cursor-pointer items-center gap-1 rounded border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
					>
						<Columns2Icon className="size-3" aria-hidden />
						Split layout: {splitLayout ? "On" : "Off"}
					</button>
					{onProposeTimerExtend && (
						<button
							type="button"
							data-testid="propose-timer-extend"
							onClick={onProposeTimerExtend}
							className="inline-flex cursor-pointer items-center gap-1 rounded border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
						>
							<PlusCircleIcon className="size-3" aria-hidden />
							Propose +5m
						</button>
					)}
				</div>

				{noveltySuggestion?.due && noveltySuggestion.message && (
					<span
						data-testid="micro-novelty-cue"
						className="inline-flex items-center gap-1 text-[11px] text-muted-foreground"
					>
						<SparklesIcon className="size-3 text-primary" aria-hidden />
						{noveltySuggestion.message}
					</span>
				)}
			</div>

			{openProposals.map((proposal) => (
				<div
					key={proposal.id}
					data-testid="autonomy-proposal-bar"
					role="region"
					aria-label="Pending autonomy confirmation"
					className="flex items-center justify-between gap-2 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5"
				>
					<span className="text-foreground">
						<strong className="uppercase tracking-wide text-[10px] text-amber-700 dark:text-amber-300">
							Confirm {proposal.kind.replace(/_/g, " ")}:
						</strong>{" "}
						{proposal.summary}
					</span>
					<div className="flex shrink-0 items-center gap-1.5">
						<button
							type="button"
							onClick={() => onResolveProposal(proposal.id, "confirm")}
							className="inline-flex cursor-pointer items-center gap-1 rounded bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground hover:opacity-90"
						>
							<CheckIcon className="size-3" aria-hidden />
							Approve
						</button>
						<button
							type="button"
							onClick={() => onResolveProposal(proposal.id, "reject")}
							className="inline-flex cursor-pointer items-center gap-1 rounded border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
						>
							<XIcon className="size-3" aria-hidden />
							Decline
						</button>
					</div>
				</div>
			))}
		</div>
	);
}
