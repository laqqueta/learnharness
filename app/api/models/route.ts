import { modelCatalogHttp, refreshAntigravityModelsForRoute } from "@/src/server";
import type { ModelCatalogHttpRefreshResponse } from "@/src/core";

const headers = { "Cache-Control": "no-store" };

/**
 * The model picker's data: Antigravity (ACP) and DeepSeek catalog DTOs.
 * Never blocks on Antigravity cold-start; signals `antigravityDiscoveryNeeded`
 * when an uncached local `agy` binary is present.
 */
export async function GET() {
	return Response.json(modelCatalogHttp(), { headers });
}

/** Force-refresh local Antigravity ACP model discovery (zero outbound remote calls). */
export async function POST() {
	let outcome;
	try { outcome = await refreshAntigravityModelsForRoute(); }
	catch { return Response.json({ error: "Model catalog refresh failed" }, { status: 502, headers }); }
	return Response.json({ outcome, catalog: modelCatalogHttp() } satisfies ModelCatalogHttpRefreshResponse, { headers });
}
