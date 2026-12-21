"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowUpRightIcon, BookmarkPlusIcon, Trash2Icon } from "lucide-react";
import {
	PARKING_LOT_NOTE_MAX_CHARS,
	PARKING_LOT_TITLE_MAX_CHARS,
	type ParkedTangent,
} from "@/src/core";

export interface ParkingLotPanelProps {
	sourceChatId: string;
	initialTitle?: string;
	onPromoted?: (promotedChatId: string) => void;
}

export function ParkingLotPanel({
	sourceChatId,
	initialTitle = "",
	onPromoted,
}: ParkingLotPanelProps) {
	const [items, setItems] = useState<ParkedTangent[]>([]);
	const [warning, setWarning] = useState<string | null>(null);
	const [title, setTitle] = useState(initialTitle);
	const [note, setNote] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (initialTitle) setTitle(initialTitle);
	}, [initialTitle]);

	const loadItems = useCallback(async () => {
		try {
			const res = await fetch("/api/parking-lot", { cache: "no-store" });
			if (!res.ok) return;
			const data = (await res.json()) as { items?: ParkedTangent[]; warning?: string };
			setItems(data.items ?? []);
			setWarning(data.warning ?? null);
		} catch {
			// Keep existing items on transient read error.
		}
	}, []);

	useEffect(() => {
		void loadItems();
	}, [loadItems]);

	const handlePark = async (e: React.FormEvent) => {
		e.preventDefault();
		setBusy(true);
		setError(null);
		try {
			const res = await fetch("/api/parking-lot", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					sourceChatId,
					title,
					note: note.trim() || undefined,
				}),
			});
			const data = (await res.json()) as { item?: ParkedTangent; error?: string };
			if (!res.ok) {
				setError(data.error ?? "Could not park tangent.");
				return;
			}
			if (data.item) {
				setItems((prev) => [data.item!, ...prev]);
				setTitle("");
				setNote("");
			}
		} catch {
			setError("Unable to reach parking lot.");
		} finally {
			setBusy(false);
		}
	};

	const handleAction = async (
		id: string,
		action: "promote" | "dismiss",
		mode?: "mission_15m" | "side_quest_2m",
	) => {
		setBusy(true);
		setError(null);
		try {
			const res = await fetch("/api/parking-lot", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ id, action, ...(mode ? { mode } : {}) }),
			});
			const data = (await res.json()) as {
				item?: ParkedTangent;
				promotedChatId?: string;
				error?: string;
			};
			if (!res.ok) {
				setError(data.error ?? "Action failed.");
				return;
			}
			if (data.item) {
				setItems((prev) => prev.map((it) => (it.id === id ? data.item! : it)));
			}
			if (data.promotedChatId) {
				onPromoted?.(data.promotedChatId);
			}
		} catch {
			setError("Unable to update tangent.");
		} finally {
			setBusy(false);
		}
	};

	const visibleItems = items.filter((item) => item.status !== "dismissed");

	return (
		<div data-testid="parking-lot-panel" className="flex h-full min-h-0 flex-col gap-3 p-3">
			<div className="space-y-0.5">
				<h2 className="text-xs font-semibold uppercase tracking-wide text-foreground">
					Tangent Parking Lot
				</h2>
				<p className="text-[11px] text-muted-foreground">
					Parked items stay outside active tutor context until you promote them.
				</p>
			</div>

			{warning && (
				<p role="status" className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-300">
					{warning}
				</p>
			)}

			<form onSubmit={(e) => void handlePark(e)} className="flex flex-col gap-2">
				<input
					type="text"
					value={title}
					maxLength={PARKING_LOT_TITLE_MAX_CHARS}
					onChange={(e) => setTitle(e.target.value)}
					placeholder="Park a rabbit hole (<= 140 chars)..."
					aria-label="Tangent title"
					className="rounded border border-border bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
				/>
				<textarea
					value={note}
					maxLength={PARKING_LOT_NOTE_MAX_CHARS}
					onChange={(e) => setNote(e.target.value)}
					rows={2}
					placeholder="Optional 1-line cue for later..."
					aria-label="Tangent note"
					className="resize-none rounded border border-border bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
				/>
				<button
					type="submit"
					disabled={busy || title.trim().length === 0}
					className="flex cursor-pointer items-center justify-center gap-1.5 rounded bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
				>
					<BookmarkPlusIcon className="size-3.5" aria-hidden />
					Park Tangent
				</button>
			</form>

			{error && (
				<p role="alert" className="text-xs text-destructive">
					{error}
				</p>
			)}

			<ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
				{visibleItems.map((item) => (
					<li
						key={item.id}
						data-testid="parked-tangent-item"
						className="rounded border border-border bg-card p-2.5 text-xs"
					>
						<div className="flex items-start justify-between gap-2">
							<p className="font-medium text-foreground">{item.title}</p>
							<span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">
								{item.status}
							</span>
						</div>
						{item.note && (
							<p className="mt-1 text-[11px] text-muted-foreground">{item.note}</p>
						)}
						<div className="mt-2 flex flex-wrap items-center gap-1.5">
							{item.status === "parked" ? (
								<>
									<button
										type="button"
										disabled={busy}
										onClick={() => void handleAction(item.id, "promote", "mission_15m")}
										className="flex cursor-pointer items-center gap-1 rounded border border-border px-2 py-0.5 text-[11px] hover:bg-accent disabled:opacity-50"
									>
										<ArrowUpRightIcon className="size-3" aria-hidden />
										15m Mission
									</button>
									<button
										type="button"
										disabled={busy}
										onClick={() => void handleAction(item.id, "promote", "side_quest_2m")}
										className="cursor-pointer rounded border border-border px-2 py-0.5 text-[11px] hover:bg-accent disabled:opacity-50"
									>
										2m Side Quest
									</button>
									<button
										type="button"
										disabled={busy}
										aria-label="Dismiss tangent"
										onClick={() => void handleAction(item.id, "dismiss")}
										className="ml-auto cursor-pointer rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive disabled:opacity-50"
									>
										<Trash2Icon className="size-3" />
									</button>
								</>
							) : (
								item.promotedChatId && (
									<a
										href={`/chat/${encodeURIComponent(item.promotedChatId)}`}
										className="flex items-center gap-1 text-[11px] text-primary hover:underline"
									>
										<ArrowUpRightIcon className="size-3" aria-hidden />
										Open promoted session
									</a>
								)
							)}
						</div>
					</li>
				))}
				{visibleItems.length === 0 && (
					<li className="py-4 text-center text-xs text-muted-foreground">
						No parked tangents yet.
					</li>
				)}
			</ul>
		</div>
	);
}
