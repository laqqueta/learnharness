import React, { act } from "react";
(globalThis as Record<string, unknown>).React = React;
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, describe, test } from "node:test";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { parseHTML } from "linkedom";
import { AntigravityInstallationStatus, antigravityStatusLabel } from "../components/settings/antigravity-status.tsx";
import { SetupKeysBody } from "../components/setup-dialog.tsx";
import { KeysSection } from "../components/settings/keys-section.tsx";
import { CATALOG_REFRESH_MESSAGES } from "../components/model-catalog.ts";
import { planCostLabel } from "../components/usage-format.ts";
import { ANTIGRAVITY_MINIMUM_VERSION, DICTATION_ENGINES } from "../src/core/index.ts";
import { InteractionLayersProvider } from "../components/interaction-layers.tsx";

const dom = parseHTML("<html><body></body></html>");
Object.assign(globalThis, {
	window: dom.window,
	document: dom.window.document,
	Element: dom.window.Element,
	HTMLElement: dom.window.HTMLElement,
	CustomEvent: dom.window.CustomEvent,
	IS_REACT_ACT_ENVIRONMENT: true,
});

const originalFetch = globalThis.fetch;
let root: Root | undefined;
let host: HTMLDivElement | undefined;

afterEach(async () => {
	if (root) {
		await act(async () => {
			root?.unmount();
		});
	}
	root = undefined;
	host?.remove();
	host = undefined;
	globalThis.fetch = originalFetch;
});

async function mount(element: React.ReactElement) {
	host = document.createElement("div");
	document.body.appendChild(host);
	root = createRoot(host);
	await act(async () => {
		root?.render(element);
	});
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 15));
	});
}

describe("T4 UI — always-on Antigravity, DeepSeek setup/settings, narrowed dictation", () => {
	test("AntigravityInstallationStatus renders live status + Check again with zero opt-in toggle", async () => {
		const calls: string[] = [];
		globalThis.fetch = (async (url, init) => {
			calls.push(`${init?.method ?? "GET"} ${url}`);
			assert.notEqual(url, "/api/settings");
			assert.notEqual(url, "/api/settings/antigravity");
			assert.equal(new Headers(init?.headers).get("x-learnharness-antigravity"), "1");
			assert.equal(init?.cache, "no-store");
			if (url === "/api/antigravity?refresh=cached") {
				return Response.json({
					state: "update-required",
					version: "1.5.20",
					minimumVersion: ANTIGRAVITY_MINIMUM_VERSION,
					catalogError: "Please update agy",
				});
			}
			assert.equal(url, "/api/antigravity");
			return Response.json({
				state: "meets-minimum",
				version: "1.5.30",
				minimumVersion: ANTIGRAVITY_MINIMUM_VERSION,
				modelCount: 3,
			});
		}) as typeof fetch;

		await mount(<AntigravityInstallationStatus />);

		assert.equal(document.querySelector('[role="switch"]'), null, "opt-in toggle must not render");
		assert.equal(
			document.querySelector('[role="status"]')?.textContent,
			"Version 1.5.20 · update required",
		);
		assert.equal(document.querySelector('[role="alert"]')?.textContent, "Please update agy");
		assert.deepEqual(calls, ["GET /api/antigravity?refresh=cached"]);

		const checkAgain = document.querySelector<HTMLButtonElement>('[data-testid="antigravity-check-again"]');
		assert.ok(checkAgain, "Check again button must render");
		await act(async () => {
			checkAgain.click();
		});
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 15));
		});
		assert.equal(
			document.querySelector('[role="status"]')?.textContent,
			"Version 1.5.30 · 3 models discovered",
		);
		assert.equal(document.querySelector('[role="alert"]'), null);
		assert.deepEqual(calls, ["GET /api/antigravity?refresh=cached", "GET /api/antigravity"]);

		assert.equal(
			antigravityStatusLabel({ state: "not-found", version: null, minimumVersion: ANTIGRAVITY_MINIMUM_VERSION }),
			"Not found",
		);
	});

	test("SetupKeysBody renders Antigravity primary status and DeepSeek API input with zero Subscriptions/Custom/Dropdown", () => {
		const html = renderToStaticMarkup(
			<SetupKeysBody
				value=""
				saving={false}
				error={null}
				onValue={() => {}}
				onSave={() => {}}
			/>,
		);
		assert.match(html, /data-testid="setup-stage-keys"/);
		assert.match(html, /data-testid="antigravity-installation"/);
		assert.match(html, /data-testid="antigravity-check-again"/);
		assert.match(html, /DEEPSEEK_API_KEY/);
		assert.match(html, /data-testid="setup-key-input"/);
		assert.match(html, /data-testid="setup-key-save"/);
		assert.doesNotMatch(html, /data-testid="setup-key-provider"/);
		assert.doesNotMatch(html, /Subscriptions/);
		assert.doesNotMatch(html, /Custom endpoint/i);
		assert.doesNotMatch(html, /role="switch"/);
	});

	test("KeysSection renders top-level Antigravity card, DeepSeek API row, and narrowed Dictation", async () => {
		globalThis.fetch = (async (url) => {
			if (url === "/api/keys") {
				return Response.json({
					keys: [],
					providers: [{ id: "deepseek", envVar: "DEEPSEEK_API_KEY", label: "DeepSeek" }],
				});
			}
			if (url === "/api/settings") {
				return Response.json({ settings: { version: 1, dictation: { engine: "deepgram" } } });
			}
			if (String(url).startsWith("/api/antigravity")) {
				return Response.json({
					state: "not-found",
					version: null,
					minimumVersion: ANTIGRAVITY_MINIMUM_VERSION,
				});
			}
			return Response.json({});
		}) as typeof fetch;

		await mount(
			<InteractionLayersProvider>
				<KeysSection />
			</InteractionLayersProvider>,
		);

		assert.ok(document.querySelector('[data-testid="group-antigravity"]'), "top-level Antigravity group must render");
		assert.ok(document.querySelector('[data-testid="group-provider-keys"]'), "DeepSeek API group must render");
		assert.ok(document.querySelector('[data-testid="key-deepseek_api_key"]'), "DeepSeek key row must render");
		assert.ok(document.querySelector('[data-testid="group-dictation"]'), "Dictation group must render");
		assert.ok(document.querySelector('[data-testid="group-search"]'), "Search group must render");
		assert.equal(document.querySelector('[data-testid="group-subscriptions"]'), null);
		assert.equal(document.querySelector('[data-testid="group-external-cli"]'), null);
		assert.equal(document.querySelector('[data-testid="add-provider"]'), null);
		assert.equal(document.querySelector('[data-testid="dictation-groq-model"]'), null);
		assert.deepEqual(
			DICTATION_ENGINES.map((engine) => engine.id),
			["deepgram", "parakeet", "custom"],
		);
	});

	test("catalog refresh messages and planCostLabel have zero pi.dev / ChatGPT residue", () => {
		for (const copy of Object.values(CATALOG_REFRESH_MESSAGES)) {
			assert.doesNotMatch(copy, /pi\.dev/i);
		}
		assert.equal(planCostLabel(null, undefined), "—");
		assert.equal(planCostLabel(0.12, ["CLI"]), "$0.1200 + CLI");
	});
});

describe("T5 Electron & T6 Packaging static integrity", () => {
	const rootDir = path.resolve(import.meta.dirname, "..");

	test("every relative require in electron/*.cjs resolves on disk and zero retired IPC channels remain", () => {
		const electronDir = path.join(rootDir, "electron");
		const files = fs.readdirSync(electronDir).filter((name) => name.endsWith(".cjs"));
		assert.ok(files.includes("main.cjs") && files.includes("preload.cjs") && files.includes("desktop-api.cjs"));
		for (const retired of [
			"chatgpt.cjs",
			"chatgpt-ipc.cjs",
			"subscriptions.cjs",
			"subscription-ipc.cjs",
			"subscription-store.cjs",
			"web-subscription-browser.cjs",
		]) {
			assert.equal(fs.existsSync(path.join(electronDir, retired)), false, `retired electron file still exists: ${retired}`);
		}
		for (const file of files) {
			const source = fs.readFileSync(path.join(electronDir, file), "utf8");
			assert.doesNotMatch(source, /lh:(chatgpt|subscriptions):/, `retired IPC channel in electron/${file}`);
			for (const match of source.matchAll(/require\(["'](\.[^"']+)["']\)/g)) {
				const target = path.resolve(electronDir, match[1]!);
				assert.ok(fs.existsSync(target), `broken relative require in electron/${file}: ${match[1]}`);
			}
		}
	});

	test("packaging configs use generic credential guards with zero retired provider asset pins", () => {
		const nextConfig = fs.readFileSync(path.join(rootDir, "next.config.ts"), "utf8");
		const buildServer = fs.readFileSync(path.join(rootDir, "scripts/build-server.mjs"), "utf8");
		const buildCorePlugins = fs.readFileSync(path.join(rootDir, "scripts/build-core-plugins.mjs"), "utf8");
		assert.match(nextConfig, /\*-credentials\.json\*/);
		assert.doesNotMatch(nextConfig, /chatgpt-credentials|github-copilot|gcp-metadata|json-bigint|bignumber/);
		assert.match(buildServer, /-credentials\\\.json/);
		assert.doesNotMatch(buildServer, /chatgpt-logo-white|chatgpt|github-copilot|gcp-metadata/);
		assert.match(buildCorePlugins, /\.\*-credentials\\\.json/);
		assert.doesNotMatch(buildCorePlugins, /chatgpt|github-copilot/);
		assert.equal(fs.existsSync(path.join(rootDir, "public/siwc/chatgpt-logo-white.svg")), false);
		assert.equal(fs.existsSync(path.join(rootDir, "scripts/smoke-web-subscriptions.mjs")), false);
	});
});
