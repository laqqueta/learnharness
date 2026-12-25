import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { DICTATION_MAX_PCM_BYTES } from "../src/core/dictation.ts";
import type { DictationSettings } from "../src/core/settings.ts";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lh-batch-stt-"));
const authFile = path.join(tmp, "auth.json");
process.env.LH_AUTH_FILE = authFile;
process.env.LH_DATA_DIR = path.join(tmp, "data");
process.env.LH_IGNORE_ENV_KEYS = "1";
fs.writeFileSync(authFile, "{}");
const { batchTranscriptionPost } = await import("../src/server/batch-stt.ts");
const { customSttKeyGet, customSttKeyMutation } = await import("../src/server/custom-stt-key.ts");
const { writeSettings } = await import("../src/store/settings.ts");
const { authStore, writeCustomSttAuth } = await import("../src/store/auth.ts");
const { PUT: putSettings } = await import("../app/api/settings/[section]/route.ts");
const { GET: getSettings } = await import("../app/api/settings/route.ts");
const { SETTINGS_FILE } = await import("../config.ts");

const base = "http://localhost:8000/v1";
const defaults: Required<DictationSettings> = {
	engine: "custom", language: "en", customBaseUrl: base, customModel: "whisper",
};
const pcm = new Uint8Array([0, 0, 1, 128, 255, 127]);
const fakeKeys = { DEEPSEEK_API_KEY: "fake-deepseek", unknown: { preserve: true } };
const custom = { ...defaults, engine: "custom", customBaseUrl: base, customModel: "whisper" } as const;

beforeEach(() => {
	fs.writeFileSync(authFile, JSON.stringify(fakeKeys));
	writeSettings({ version: 1, dictation: defaults });
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

function recording(config: Required<DictationSettings> = defaults, options: RequestInit = {}) {
	return new Request(`http://localhost/api/stt/transcribe/${config.engine}`, {
		method: "POST", body: pcm, ...options,
		headers: { "content-type": "application/octet-stream", "x-dictation-config": encodeURIComponent(JSON.stringify(config)), ...options.headers },
	});
}
const never = async () => { assert.fail("unexpected transcription"); };
function deps(fetchFn: typeof fetch = never, local = never) { return { fetchFn, local }; }
function mutation(method: string, body: object) {
	return customSttKeyMutation(new Request("http://localhost/api/stt/custom-key", {
		method, body: JSON.stringify(body), headers: { "content-type": "application/json" },
	}));
}
const getKey = () => customSttKeyGet(new Request("http://localhost/api/stt/custom-key"));

test("settings reports the live engine choice, without exposing credentials or persisting defaults", async () => {
	writeSettings({ version: 1, dictation: { language: "pl" } });
	const first = await getSettings();
	assert.equal(first.headers.get("cache-control"), "no-store");
	const absent = await first.json();
	assert.equal(absent.dictationEngine, null, "unrelated API keys never select dictation");
	assert.equal(absent.settings.dictation.engine, undefined);
	fs.writeFileSync(authFile, JSON.stringify({ ...fakeKeys, DEEPGRAM_API_KEY: "fake-deepgram" }));
	const legacy = await (await getSettings()).json();
	assert.equal(legacy.dictationEngine, "deepgram");
	assert.equal(legacy.settings.dictation.engine, undefined);
	assert.ok(!JSON.stringify(legacy).includes("fake-deepgram"));
	writeSettings({ version: 1, dictation: { engine: "parakeet" } });
	assert.equal((await (await getSettings()).json()).dictationEngine, "parakeet");
});

test("malformed persisted engine cannot fall back to a legacy Deepgram key", async () => {
	fs.writeFileSync(authFile, JSON.stringify({ ...fakeKeys, DEEPGRAM_API_KEY: "fake-deepgram" }));
	for (const raw of [
		'{', 'null', '[]',
		...([null, [], "parakeet", { engine: null }, { engine: "not-an-engine" }, { engine: 7 }].map(dictation => JSON.stringify({ version: 1, dictation }))),
	]) {
		fs.writeFileSync(SETTINGS_FILE, raw);
		const body = await (await getSettings()).json();
		assert.equal(body.dictationEngine, undefined, `invalid routing: ${raw}`);
	}
	fs.rmSync(SETTINGS_FILE);
	assert.equal((await (await getSettings()).json()).dictationEngine, "deepgram", "genuinely absent settings are legacy eligible");
});

test("unreadable settings cannot fall back to a legacy Deepgram key", async (t) => {
	fs.writeFileSync(authFile, JSON.stringify({ ...fakeKeys, DEEPGRAM_API_KEY: "fake-deepgram" }));
	const read = fs.readFileSync;
	// The independent file-access read succeeds. It must not serve as proof
	// that the subsequent authoritative settings snapshot was readable.
	let settingsReads = 0;
	t.mock.method(fs, "readFileSync", (...args: unknown[]) => {
		if (args[0] === SETTINGS_FILE && ++settingsReads > 1) throw Object.assign(new Error("synthetic unreadable settings"), { code: "EACCES" });
		return Reflect.apply(read, fs, args);
	});
	const body = await (await getSettings()).json();
	assert.equal(body.fileAccessError, undefined);
	assert.equal(body.dictationEngine, undefined);
	assert.equal(body.settings, null);
});

test("custom receives one WAV multipart request with correct model/language and own credential", async () => {
	const config = { ...custom, language: "pt-BR" } as const;
	writeSettings({ version: 1, dictation: config });
	assert.equal((await mutation("PUT", { baseUrl: base, key: "fake-custom" })).status, 200);
	let calls = 0;
	const result = await batchTranscriptionPost(recording(config), "custom", deps(async (url, init) => {
		calls++;
		assert.equal(String(url), `${base}/audio/transcriptions`);
		assert.equal(init?.redirect, "error");
		assert.equal(init?.method, "POST");
		assert.equal(new Headers(init?.headers).get("authorization"), "Bearer fake-custom");
		const form = init?.body as FormData;
		assert.equal(form.get("model"), "whisper");
		assert.equal(form.get("language"), "pt");
		assert.equal(form.get("response_format"), "json");
		const file = form.get("file") as File;
		assert.equal(file.type, "audio/wav");
		const wav = Buffer.from(await file.arrayBuffer());
		assert.equal(wav.toString("ascii", 0, 4), "RIFF");
		assert.equal(wav.readUInt32LE(4), 36 + pcm.length);
		assert.equal(wav.toString("ascii", 8, 16), "WAVEfmt ");
		assert.equal(wav.readUInt16LE(20), 1);
		assert.equal(wav.readUInt16LE(22), 1);
		assert.equal(wav.readUInt32LE(24), 16000);
		assert.equal(wav.readUInt16LE(34), 16);
		assert.equal(wav.readUInt32LE(40), pcm.length);
		assert.deepEqual(wav.subarray(44), Buffer.from(pcm));
		return Response.json({ text: "Olá" });
	}));
	assert.equal(calls, 1);
	assert.equal(result.status, 200);
	assert.deepEqual(await result.json(), { text: "Olá" });
});

test("keyless custom and multilingual omit authorization and language; other cloud keys cannot substitute", async () => {
	const config = { ...custom, language: "multi" } as const;
	writeSettings({ version: 1, dictation: config });
	writeCustomSttAuth({ baseUrl: `${base}/another`, key: "wrong-target" });
	let called = false;
	const res = await batchTranscriptionPost(recording(config), "custom", deps(async (_url, init) => {
		called = true;
		assert.equal(new Headers(init?.headers).has("authorization"), false);
		assert.equal((init?.body as FormData).has("language"), false);
		return Response.json({ text: "" });
	}));
	assert.equal(called, true);
	assert.equal(res.status, 200);
});

test("a saved Chinese regional preference is sent only as the generic batch language hint", async () => {
	const config = { ...custom, language: "zh-HK" } as const;
	writeSettings({ version: 1, dictation: config });
	const res = await batchTranscriptionPost(recording(config), "custom", deps(async (_url, init) => {
		assert.equal((init?.body as FormData).get("language"), "zh");
		return Response.json({ text: "文字" });
	}));
	assert.equal(res.status, 200);
});

test("Parakeet receives unchanged PCM and ignores unrelated language settings", async () => {
	const config = { ...defaults, engine: "parakeet" } as const;
	writeSettings({ version: 1, dictation: { ...config, language: "fr" } });
	const res = await batchTranscriptionPost(recording(config), "parakeet", {
		fetchFn: never,
		local: async (audio, signal) => {
			assert.equal(signal.aborted, false);
			assert.deepEqual(audio, pcm);
			return "offline text";
		},
	});
	assert.deepEqual(await res.json(), { text: "offline text" });
});

test("reject mismatched engine, malformed settings, changed relevant config, and unsupported engine before transport", async () => {
	assert.equal((await batchTranscriptionPost(recording(), "parakeet", deps())).status, 400);
	assert.equal((await batchTranscriptionPost(recording(), "deepgram", deps())).status, 404);
	assert.equal((await batchTranscriptionPost(recording(), "openai", deps())).status, 404);
	assert.equal((await batchTranscriptionPost(recording(), "groq", deps())).status, 404);
	assert.equal((await batchTranscriptionPost(recording(defaults, { headers: { "x-dictation-config": "%" } }), "custom", deps())).status, 400);
	assert.equal((await batchTranscriptionPost(recording({ ...defaults, language: "fr" }), "custom", deps())).status, 409);
	writeSettings({ version: 1, dictation: { ...defaults, engine: "parakeet" } });
	assert.equal((await batchTranscriptionPost(recording(custom), "custom", deps())).status, 409);
	writeSettings({ version: 1, dictation: custom });
	assert.equal((await batchTranscriptionPost(recording({ ...custom, customBaseUrl: `${base}/other` }), "custom", deps())).status, 409);
	assert.equal((await batchTranscriptionPost(recording({ ...custom, customModel: "other" }), "custom", deps())).status, 409);
});

test("recheck endpoint after streaming upload, not just at admission", async () => {
	writeSettings({ version: 1, dictation: custom });
	const body = new ReadableStream<Uint8Array>({ pull(controller) {
		writeSettings({ version: 1, dictation: { ...custom, customBaseUrl: `${base}/new` } });
		controller.enqueue(pcm);
		controller.close();
	} });
	const r = recording(custom, { body, duplex: "half" } as RequestInit);
	assert.equal((await batchTranscriptionPost(r, "custom", deps())).status, 409);
});

test("reject empty, odd, oversized, or non-PCM bodies; stream cap works without Content-Length", async () => {
	for (const body of [new Uint8Array(), new Uint8Array(1)]) {
		assert.equal((await batchTranscriptionPost(recording(defaults, { body }), "custom", deps())).status, 400);
	}
	assert.equal((await batchTranscriptionPost(recording(defaults, { headers: { "content-type": "audio/wav" } }), "custom", deps())).status, 415);
	assert.equal((await batchTranscriptionPost(recording(defaults, { headers: { "content-length": String(DICTATION_MAX_PCM_BYTES + 2) } }), "custom", deps())).status, 413);
	let cancelled = false;
	const body = new ReadableStream<Uint8Array>({
		pull(controller) { controller.enqueue(new Uint8Array(DICTATION_MAX_PCM_BYTES + 2)); },
		cancel() { cancelled = true; },
	});
	assert.equal((await batchTranscriptionPost(recording(defaults, { body, duplex: "half" } as RequestInit), "custom", deps())).status, 413);
	assert.equal(cancelled, true);
});

test("malformed, oversized and upstream rejected responses never expose raw error", async () => {
	for (const response of [Response.json({ text: 42 }), new Response("sensitive upstream credential", { status: 401 }), new Response("x".repeat(1024 * 1024 + 1))]) {
		const res = await batchTranscriptionPost(recording(), "custom", deps(async () => response));
		assert.equal(res.status, 502);
		assert.doesNotMatch(await res.text(), /sensitive upstream credential/);
	}
});

test("custom server error behavior returns sanitized 502 message", async () => {
	writeSettings({ version: 1, dictation: custom });
	const res = await batchTranscriptionPost(recording(custom), "custom", deps(async () => Response.json({ error: { code: "credit_balance_exhausted" } }, { status: 429 })));
	assert.equal(res.status, 502);
	assert.deepEqual(await res.json(), { message: "Custom transcription server transcription failed (429)." });
});

test("cancellation interrupts blocked response body and never returns a transcript", async () => {
	const controller = new AbortController();
	let cancelled = false;
	const res = await batchTranscriptionPost(recording(defaults, { signal: controller.signal }), "custom", deps(async () => {
		const body = new ReadableStream<Uint8Array>({ cancel() { cancelled = true; } });
		setTimeout(() => controller.abort(), 0);
		return new Response(body);
	}));
	assert.equal(res.status, 499);
	assert.equal(cancelled, true);
});

test("custom key is bound, hidden from generic inventory, and permanently cleared on settings URL rebind", async () => {
	writeSettings({ version: 1, dictation: custom });
	assert.equal((await mutation("PUT", { baseUrl: `${base}/wrong`, key: "secret" })).status, 409);
	const put = await mutation("PUT", { baseUrl: `${base}/`, key: "secret" });
	assert.deepEqual(await put.json(), { keyPresent: true });
	assert.deepEqual(await getKey().json(), { keyPresent: true });
	assert.deepEqual(authStore.authVars(), { DEEPSEEK_API_KEY: "fake-deepseek" });
	assert.equal((fs.statSync(authFile).mode & 0o777), 0o600);
	assert.deepEqual(JSON.parse(fs.readFileSync(authFile, "utf8")).unknown, { preserve: true });
	for (const url of [`${base}/other`, base]) {
		assert.equal((await putSettings(new Request("http://localhost/api/settings/dictation", {
			method: "PUT", body: JSON.stringify({ ...custom, customBaseUrl: url }),
		}), { params: Promise.resolve({ section: "dictation" }) })).status, 200);
		assert.deepEqual(await getKey().json(), { keyPresent: false });
	}
	assert.equal((await mutation("PUT", { baseUrl: base, key: "new-secret" })).status, 200);
	assert.equal((await mutation("DELETE", { baseUrl: base })).status, 200);
	assert.deepEqual(await getKey().json(), { keyPresent: false });
});

test("custom credential mutations refuse cross-origin requests and preserve corrupt auth file", async () => {
	writeSettings({ version: 1, dictation: custom });
	const res = await customSttKeyMutation(new Request("http://localhost/api/stt/custom-key", {
		method: "PUT", body: JSON.stringify({ baseUrl: base, key: "secret" }),
		headers: { "content-type": "application/json", origin: "http://evil.example" },
	}));
	assert.equal(res.status, 403);
	fs.writeFileSync(authFile, "{malformed");
	assert.equal((await mutation("PUT", { baseUrl: base, key: "secret" })).status, 500);
	assert.equal(fs.readFileSync(authFile, "utf8"), "{malformed");
});
