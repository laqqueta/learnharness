import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { parseHTML } from "linkedom";
import { AntigravityInstallationStatus, antigravityStatusLabel } from "../components/settings/antigravity-status.tsx";
import { ANTIGRAVITY_MINIMUM_VERSION } from "../src/core/contracts/antigravity.ts";

const dom = parseHTML("<html><body></body></html>");
Object.assign(globalThis, { window: dom.window, document: dom.window.document, Element: dom.window.Element, HTMLElement: dom.window.HTMLElement,
	CustomEvent: dom.window.CustomEvent, IS_REACT_ACT_ENVIRONMENT: true });
const originalFetch = globalThis.fetch;
let root: Root | undefined, host: HTMLDivElement | undefined;
const button = () => document.querySelector<HTMLButtonElement>('[data-testid="antigravity-check-again"]');
const label = () => document.querySelector('[role="status"]')?.textContent;
function fixture(opts: { catalogError?: string } = {}) {
	const calls: string[] = [];
	globalThis.fetch = (async (url, init) => {
		calls.push(`${init?.method ?? "GET"} ${url}`);
		assert.equal(new Headers(init?.headers).get("x-learnharness-antigravity"), "1");
		assert.equal(init?.cache, "no-store");
		if (url === "/api/antigravity?refresh=cached") {
			return Response.json(
				opts.catalogError
					? { state: "meets-minimum", version: "1.5.28", minimumVersion: ANTIGRAVITY_MINIMUM_VERSION, catalogError: opts.catalogError }
					: { state: "update-required", version: "1.5.28-rc.1", minimumVersion: ANTIGRAVITY_MINIMUM_VERSION },
			);
		}
		assert.equal(url, "/api/antigravity");
		return Response.json({ state: "meets-minimum", version: "1.5.28", minimumVersion: ANTIGRAVITY_MINIMUM_VERSION, modelCount: 2 });
	}) as typeof fetch;
	return calls;
}
async function mount() {
	host = document.createElement("div"); document.body.append(host); root = createRoot(host);
	await act(async () => root!.render(<AntigravityInstallationStatus />));
}
afterEach(async () => {
	await act(async () => root?.unmount()); host?.remove(); root = undefined; host = undefined;
	globalThis.fetch = originalFetch;
});

test("always-on SSR renders Antigravity status surface without an enable toggle", () => {
	const html = renderToStaticMarkup(<AntigravityInstallationStatus />);
	assert.ok(!html.includes('role="switch"'), "Antigravity is always-on; no opt-in switch");
	assert.ok(html.includes("Antigravity (ACP)"));
	assert.ok(html.includes("Check again"));
	assert.ok(html.includes("LearnHarness approval"));
});

test("mounts directly with cached check, renders caveats, and explicit recheck refreshes metadata", async () => {
	const calls = fixture(); await mount();
	assert.equal(document.querySelector('[role="switch"]'), null);
	assert.deepEqual(calls, ["GET /api/antigravity?refresh=cached"]);
	assert.equal(label(), "Version 1.5.28-rc.1 · update required");
	assert.match(document.body.textContent ?? "", /Requires v1\.5\.28\+/);
	assert.match(document.body.textContent ?? "", /no background process required/);
	assert.match(document.body.textContent ?? "", /not a guarantee of quota or successful inference/);
	assert.match(document.body.textContent ?? "", /Antigravity controls billing/);
	assert.match(document.body.textContent ?? "", /Actions already allowed by the CLI may not request LearnHarness approval/);
	assert(document.querySelector("strong")?.textContent?.includes("Install and sign in"));
	assert.equal(document.querySelector("a")?.getAttribute("href"), "https://antigravity.google/docs/getting-started");
	await act(async () => button()!.click());
	assert.equal(label(), "Version 1.5.28 · 2 models discovered");
	assert.deepEqual(calls, ["GET /api/antigravity?refresh=cached", "GET /api/antigravity"]);
});

test("catalogError renders in an alert without misreporting discovered model access", async () => {
	fixture({ catalogError: "Discovery failed" }); await mount();
	assert.equal(label(), "Version 1.5.28 · meets minimum");
	assert.match(document.querySelector('[role="alert"]')?.textContent ?? "", /Discovery failed/);
});

test("installation status does not claim model access merely from the minimum version", () => {
	assert.equal(antigravityStatusLabel({ state: "meets-minimum", version: "1.5.28", minimumVersion: ANTIGRAVITY_MINIMUM_VERSION, catalogError: "Discovery failed" }), "Version 1.5.28 · meets minimum");
});
