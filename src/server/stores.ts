/**
 * THE COMPOSITION ROOT for storage — the single place concrete store
 * adapters are wired. Everything else (core, services, agents) codes against
 * the port types in core/ports.ts and receives instances through this
 * module. Swapping the fs adapter for SQLite later changes exactly this
 * file (and the adapter implementations in src/store/).
 */

import { chatStore } from "../store/chats.ts";
import { graphStore } from "../store/graph.ts";
import { sourceOrganizationStore } from "../store/source-organization.ts";
import { jobStore } from "../store/jobs.ts";
import { settingsStore } from "../store/settings.ts";
import { themeStore } from "../store/themes.ts";
import { applySeededModelSlots, resolveSettings, type EffectiveSettings } from "../core/settings-resolution.ts";
import { configureWorkerRequestAdmission } from "../agent/worker-request-admission.ts";
import { antigravityModels } from "../agent/antigravity/catalog.ts";
import { antigravityAvailable } from "./antigravity-config.ts";
/** The wired adapters. Satisfies core/graph.ts's GraphDeps structurally. */
export const stores = {
	chatStore,
	graphStore,
	sourceOrganizationStore,
	jobStore,
	settingsStore,
	themeStore,
};

export type Stores = typeof stores;

/**
 * The resolved view of the settings record (core/settings-resolution.ts):
 * every knob concrete over its factory default. When Antigravity is available
 * with discovered models, unset and retired-provider model slots auto-seed
 * ephemerally in memory (never mutating data/settings.json on read).
 */
export function effectiveSettings(): EffectiveSettings {
	const record = settingsStore.readSettings();
	const resolved = resolveSettings(record);
	if (!antigravityAvailable()) return resolved;
	return applySeededModelSlots(resolved, record, antigravityModels());
}

// Runtime policy is supplied at the composition root, never imported by agents.
configureWorkerRequestAdmission(() => effectiveSettings().agent.workerRequestConcurrency);
