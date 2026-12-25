"use client";
/**
 * The Providers section: Antigravity (ACP) primary runtime status at top,
 * followed by the optional DeepSeek API key row (DEEPSEEK_API_KEY), then
 * Dictation and Search credentials.
 *
 * API: GET /api/keys (masked statuses + the providers array), PUT
 * /api/keys/:id (shape-gated 400s land inline), DELETE. Saves take
 * effect immediately. Plaintext never returns from the store.
 */

import { useEffect, useRef, useState } from "react";
import {
	AUTH_KEYS,
	type AuthKeyStatus,
	type AuthProviderInfo,
} from "@/src/core";
import { SettingsGroup } from "./controls.tsx";
import { AntigravityInstallationStatus } from "./antigravity-status.tsx";
import { useInteractionLayer } from "@/components/interaction-layers";
import { notifySettingsSaved } from "@/components/settings-signal";
import { DictationLanguageSetting } from "@/components/dictation-language";
import { useDictationLanguage } from "@/components/dictation-preference";
import { CustomDictationSettings, DictationEngineSetting, ParakeetDictationSettings } from "./dictation-settings";

export type ProviderKeyInfo = AuthProviderInfo;

interface KeysResponse {
	keys: AuthKeyStatus[];
	providers?: ProviderKeyInfo[];
}

const TOOL_IDS = AUTH_KEYS.map((k) => k.id) as readonly string[];
const DEEPSEEK_ENV_VAR = "DEEPSEEK_API_KEY";
const DEEPSEEK_DOCS_URL = "https://platform.deepseek.com/api_keys";

export function classifyKeys(
	statuses: readonly AuthKeyStatus[],
	providers: readonly ProviderKeyInfo[] | undefined,
): {
	providerRows: AuthKeyStatus[];
	toolRows: AuthKeyStatus[];
	unknownRows: AuthKeyStatus[];
	addable: ProviderKeyInfo[];
} {
	const byId = new Map(statuses.map((s) => [s.id, s]));
	const isTool = (id: string) => (TOOL_IDS as readonly string[]).includes(id);
	const providerEnv = new Set((providers ?? []).flatMap(({ envVar, legacyEnvVar }) =>
		legacyEnvVar ? [envVar, legacyEnvVar] : [envVar]));
	const synth = (id: string): AuthKeyStatus => ({
		id,
		info: null,
		present: false,
		masked: null,
		source: "none",
		shadowedByEnv: false,
	});
	const providerRows: AuthKeyStatus[] = [];
	const unknownRows: AuthKeyStatus[] = [];
	for (const s of statuses) {
		if (isTool(s.id)) continue;
		if (providerEnv.has(s.id) || (!s.info && providers === undefined)) providerRows.push(s);
		else if (!s.info) unknownRows.push(s);
		else providerRows.push(s);
	}
	return {
		providerRows,
		toolRows: TOOL_IDS.map((id) => byId.get(id) ?? synth(id)),
		unknownRows,
		addable: (providers ?? []).filter((p) => !byId.has(p.envVar)),
	};
}

export function providerKeyLabel(id: string, providers: readonly ProviderKeyInfo[] | undefined): string | undefined {
	return providers?.find((p) => p.envVar === id)?.label;
}

export function keyStatusLine(status: AuthKeyStatus): string {
	if (!status.present || !status.masked) return "not set";
	const tail = status.masked.replace(/ \((\d+) chars\)$/, "");
	const chars = status.masked.match(/\((\d+) chars\)$/)?.[1] ?? "?";
	return `${tail} · ${chars}${status.source === "env" ? " · env" : ""}`;
}

function KeyTableRow({
	label,
	docsUrl,
	hint,
	status,
	visible = true,
	expanded,
	onToggle,
	onSave,
	onDelete,
	onCancel,
	testid,
}: {
	label: string;
	docsUrl?: string;
	hint?: string;
	status: AuthKeyStatus;
	visible?: boolean;
	expanded: boolean;
	onToggle: () => void;
	onSave: (value: string) => Promise<string | null>;
	onDelete?: () => Promise<string | null>;
	onCancel: () => void;
	testid: string;
}) {
	const envOwned = status.source === "env";
	const [value, setValue] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	async function save() {
		if (!value.trim() || busy) return;
		setBusy(true);
		setError(null);
		const err = await onSave(value);
		if (err) setError(err);
		else setValue("");
		setBusy(false);
	}

	async function remove() {
		if (busy || !onDelete) return;
		setBusy(true);
		setError(null);
		const err = await onDelete();
		if (err) setError(err);
		setBusy(false);
	}

	if (!visible) return null;

	if (expanded && !envOwned) {
		return (
			<div data-testid={testid}>
				<div className="flex items-center gap-2 rounded-sm px-1 py-1.5" data-testid={`${testid}-editor`}>
					<span className="shrink-0 font-ui text-xs text-foreground">{label}</span>
					<input
						type="text"
						value={value}
						onChange={(e) => setValue(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter") void save();
						}}
						placeholder="Paste key…"
						aria-label={`${label} key`}
						data-testid={`${testid}-input`}
						disabled={busy}
						autoFocus
						className="h-7 min-w-0 flex-1 rounded-sm border border-border bg-background px-1.5 font-mono text-xs text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-muted-foreground/50"
					/>
					<button
						type="button"
						onClick={() => void save()}
						disabled={busy || !value.trim()}
						data-testid={`${testid}-save`}
						className="shrink-0 text-xs text-foreground underline-offset-2 hover:underline disabled:text-muted-foreground/40 disabled:no-underline"
					>
						Save
					</button>
					<button
						type="button"
						onClick={onCancel}
						disabled={busy}
						data-testid={`${testid}-cancel`}
						className="shrink-0 text-xs text-muted-foreground/70 underline-offset-2 hover:text-foreground hover:underline"
					>
						Cancel
					</button>
					{status.present && status.source === "file" && onDelete && (
						<button
							type="button"
							onClick={() => void remove()}
							disabled={busy}
							data-testid={`${testid}-delete`}
							className="shrink-0 text-xs text-muted-foreground/70 underline-offset-2 hover:text-error hover:underline"
						>
							Delete
						</button>
					)}
				</div>
				{hint && <p className="px-1 text-xs text-muted-foreground">{hint}</p>}
				{error && (
					<p role="alert" data-testid={`${testid}-error`} className="px-1 text-xs text-error">
						{error}
					</p>
				)}
			</div>
		);
	}

	return (
		<div data-testid={testid} className={envOwned ? "opacity-40" : undefined}>
			<button
				type="button"
				aria-expanded={expanded}
				data-testid={`${testid}-row`}
				onClick={() => !envOwned && onToggle()}
				className={`flex w-full items-center justify-between gap-3 rounded-sm px-1 py-1.5 text-left ${
					envOwned ? "cursor-default" : "cursor-pointer transition-colors hover:bg-accent/50"
				}`}
			>
				<span className="font-ui text-xs text-foreground">{label}</span>
				<span className="flex items-center gap-2">
					{docsUrl && (
						<a
							href={docsUrl}
							target="_blank"
							rel="noreferrer"
							onClick={(e) => e.stopPropagation()}
							className="text-[10px] text-muted-foreground/60 underline-offset-2 hover:text-foreground hover:underline"
						>
							key ↗
						</a>
					)}
					<span data-testid={`${testid}-status`} className="font-mono text-[11px] text-muted-foreground">
						{keyStatusLine(status)}
					</span>
				</span>
			</button>
			{error && (
				<p role="alert" data-testid={`${testid}-error`} className="pl-6 text-xs text-error">
					{error}
				</p>
			)}
		</div>
	);
}

const DICTATION_KEY_ROWS = [
	{ engine: "deepgram", id: "DEEPGRAM_API_KEY", row: "DEEPGRAM_API_KEY", label: "Deepgram API key", testid: "key-deepgram_api_key" },
] as const;
const CUSTOM_DICTATION_ROW = "dictation:custom";
const isDictationEditor = (row: string | null) => row === CUSTOM_DICTATION_ROW || DICTATION_KEY_ROWS.some(item => item.row === row);

export function KeysSection({
	initialRow,
}: {
	initialRow?: string;
}) {
	const { section: dictation, selectedEngine: engine, load: loadDictationConfig } = useDictationLanguage();
	const [statuses, setStatuses] = useState<AuthKeyStatus[] | null>(null);
	const [providers, setProviders] = useState<ProviderKeyInfo[] | undefined>(undefined);
	const [loading, setLoading] = useState(true);
	const [openRow, setOpenRow] = useState<string | null>(initialRow ?? null);
	const engineRow = engine === "custom" ? CUSTOM_DICTATION_ROW : DICTATION_KEY_ROWS.find(item => item.engine === engine)?.row;
	const hiddenEditor = isDictationEditor(openRow) && engineRow !== openRow;
	useEffect(() => {
		if (hiddenEditor && dictation !== undefined && statuses !== null) setOpenRow(null);
	}, [hiddenEditor, dictation, statuses]);
	const editorScopeRef = useRef<HTMLDivElement>(null);
	useInteractionLayer({
		kind: "view", rootRef: editorScopeRef,
		enabled: openRow !== null && !hiddenEditor,
		onClose: () => {
			setOpenRow(null);
			return "closed";
		},
	});
	function toggleDictationEditor(row: string) {
		setOpenRow(previous => previous === row ? null : row);
	}
	function foldDictationEditor(row: string) {
		setOpenRow(previous => previous === row ? null : previous);
	}

	const reload = async () => {
		try {
			const body = (await fetch("/api/keys").then((r) => r.json())) as KeysResponse;
			setStatuses(body.keys ?? []);
			if (body.providers) setProviders(body.providers);
		} catch {
			setStatuses([]);
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		void reload();
		void loadDictationConfig(true).catch(() => {});
	}, [loadDictationConfig]);

	useEffect(() => {
		if (initialRow === "dictation") {
			setOpenRow(null);
			editorScopeRef.current?.querySelector('[data-testid="group-dictation"]')?.scrollIntoView?.({ block: "nearest" });
		} else if (initialRow !== undefined) setOpenRow(initialRow);
	}, [initialRow, loading]);

	async function saveKey(id: string, value: string): Promise<string | null> {
		const res = await fetch(`/api/keys/${id}`, {
			method: "PUT",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ value }),
		}).catch(() => null);
		if (!res) return "Could not confirm save. Check your connection and try again.";
		if (!res.ok) {
			const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
			return typeof body?.error === "string" ? body.error : `Save failed (${res.status})`;
		}
		await reload();
		notifySettingsSaved("keys");
		return null;
	}

	async function deleteKey(id: string): Promise<string | null> {
		const res = await fetch(`/api/keys/${id}`, { method: "DELETE" }).catch(() => null);
		if (!res) return "Could not confirm deletion. Check your connection and try again.";
		if (!res.ok) {
			const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
			return typeof body?.error === "string" ? body.error : `Delete failed (${res.status})`;
		}
		await reload();
		notifySettingsSaved("keys");
		return null;
	}

	if (loading || statuses === null) {
		return <p className="px-6 py-5 text-xs text-muted-foreground/70">Loading keys…</p>;
	}

	const { providerRows, toolRows, unknownRows } = classifyKeys(statuses, providers);
	const deepgram = toolRows.find(status => status.id === "DEEPGRAM_API_KEY")!;
	const deepseekStatus = providerRows.find((s) => s.id === DEEPSEEK_ENV_VAR) ?? {
		id: DEEPSEEK_ENV_VAR,
		info: null,
		present: false,
		masked: null,
		source: "none" as const,
		shadowedByEnv: false,
	};
	const extraProviderRows = providerRows.filter((s) => s.id !== DEEPSEEK_ENV_VAR);

	return (
		<div ref={editorScopeRef} className="contents">
			<SettingsGroup label="Antigravity (ACP)" testid="group-antigravity">
				<AntigravityInstallationStatus />
			</SettingsGroup>

			<SettingsGroup label="DeepSeek API" testid="group-provider-keys">
				<KeyTableRow
					label="DeepSeek API key"
					docsUrl={deepseekStatus.info?.docsUrl ?? DEEPSEEK_DOCS_URL}
					hint="Optional secondary API provider for background tasks and raw plugin inference."
					status={deepseekStatus}
					expanded={openRow === DEEPSEEK_ENV_VAR}
					onToggle={() => setOpenRow(openRow === DEEPSEEK_ENV_VAR ? null : DEEPSEEK_ENV_VAR)}
					onSave={async (v) => {
						const err = await saveKey(DEEPSEEK_ENV_VAR, v);
						if (!err) setOpenRow(null);
						return err;
					}}
					onCancel={() => setOpenRow(null)}
					onDelete={() => deleteKey(DEEPSEEK_ENV_VAR)}
					testid="key-deepseek_api_key"
				/>
				{extraProviderRows.map((status) => (
					<KeyTableRow
						key={status.id}
						label={providerKeyLabel(status.id, providers) ?? status.info?.label ?? status.id}
						docsUrl={status.info?.docsUrl}
						status={status}
						expanded={openRow === status.id}
						onToggle={() => setOpenRow(openRow === status.id ? null : status.id)}
						onSave={async (v) => {
							const err = await saveKey(status.id, v);
							if (!err) setOpenRow(null);
							return err;
						}}
						onCancel={() => setOpenRow(null)}
						onDelete={() => deleteKey(status.id)}
						testid={`key-${status.id.toLowerCase()}`}
					/>
				))}
				{unknownRows.length > 0 && <div data-testid="group-unknown-keys">
					{unknownRows.map((status) => <div key={status.id} data-testid={`unknown-${status.id}`} className="flex items-center justify-between gap-3 px-1 py-1.5 opacity-40">
						<span className="font-mono text-xs text-foreground">{status.id}</span>
						<span className="font-mono text-[11px] text-muted-foreground">{status.masked}</span>
					</div>)}
				</div>}
			</SettingsGroup>

			<SettingsGroup label="Dictation" testid="group-dictation">
				<DictationEngineSetting />
				{DICTATION_KEY_ROWS.map(item => {
					const status = deepgram;
					return <KeyTableRow key={item.row} visible={engine === item.engine}
						label={status.info?.label ?? item.label} docsUrl={status.info?.docsUrl} status={status}
						expanded={openRow === item.row} onToggle={() => toggleDictationEditor(item.row)}
						onSave={async value => { const err = await saveKey(item.id, value); if (!err) foldDictationEditor(item.row); return err; }}
						onCancel={() => foldDictationEditor(item.row)} onDelete={() => deleteKey(item.id)} testid={item.testid}
					/>;
				})}
				<CustomDictationSettings shown={engine === "custom"} expanded={openRow === CUSTOM_DICTATION_ROW}
					onToggle={() => toggleDictationEditor(CUSTOM_DICTATION_ROW)} onFold={() => foldDictationEditor(CUSTOM_DICTATION_ROW)} />
				{engine === "parakeet" ? <ParakeetDictationSettings /> : engine != null && <>
					<DictationLanguageSetting />
					{engine === "deepgram" && <p data-testid="dictation-setup-hint" className="px-1 text-[11px] leading-relaxed text-muted-foreground/70">
						Create a <a href="https://console.deepgram.com/" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">Deepgram API key</a> with the Member role or higher, then add it above.
					</p>}
				</>}
			</SettingsGroup>

			<SettingsGroup label="Search" testid="group-search">
				{toolRows.filter(status => status.id !== "DEEPGRAM_API_KEY").map((status) => (
					<KeyTableRow
						key={status.id}
						hint={status.id === "DEEPSEEK_SEARCH_API_KEY" ? status.info?.description : undefined}
						label={status.info?.label ?? status.id}
						docsUrl={status.info?.docsUrl}
						status={status}
						expanded={openRow === status.id}
						onToggle={() => setOpenRow(openRow === status.id ? null : status.id)}
						onSave={async (v) => {
							const err = await saveKey(status.id, v);
							if (!err) setOpenRow(null);
							return err;
						}}
						onCancel={() => setOpenRow(null)}
						onDelete={() => deleteKey(status.id)}
						testid={`key-${status.id.toLowerCase()}`}
					/>
				))}
			</SettingsGroup>
		</div>
	);
}
