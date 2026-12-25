import { normalizeBaseUrl } from "../core/settings.ts";
import { readSettings } from "../store/settings.ts";
import { readCustomSttAuth, writeCustomSttAuth } from "../store/auth.ts";
import { apiRequestRefusal } from "./desktop-access.ts";

class SttBodyLimitError extends Error {}

async function readBoundedJson(message: Request, limit: number): Promise<unknown> {
	if (Number(message.headers.get("content-length")) > limit) {
		await message.body?.cancel();
		throw new SttBodyLimitError("JSON body exceeds the allowed byte limit");
	}
	const reader = message.body?.getReader();
	if (!reader) throw new SyntaxError("Missing JSON body");
	const decoder = new TextDecoder();
	let text = "";
	let bytes = 0;
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			bytes += value.byteLength;
			if (bytes > limit) throw new SttBodyLimitError("JSON body exceeds the allowed byte limit");
			text += decoder.decode(value, { stream: true });
		}
		return JSON.parse(text + decoder.decode());
	} finally {
		await reader.cancel().catch(() => undefined);
		reader.releaseLock();
	}
}

const response = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const currentBaseUrl = () => readSettings()?.dictation?.customBaseUrl ?? "";

/** Custom STT never uses an env key or another provider's key. The full
 * normalized API base (including any path prefix) must still match. */
export function customSttKey(baseUrl: string): string | undefined {
	const credential = readCustomSttAuth();
	return baseUrl && credential?.baseUrl === baseUrl ? credential.key : undefined;
}

/** Clear BEFORE publishing a changed URL. A failed two-file edit may need
 * the key re-entered, but can never move it to another server. */
export function clearCustomSttKey(): void {
	writeCustomSttAuth(undefined);
}

export function customSttKeyGet(request: Request): Response {
	const refusal = apiRequestRefusal(request);
	if (refusal) return response({ message: refusal }, 403);
	return response({ keyPresent: Boolean(customSttKey(currentBaseUrl())) });
}

export async function customSttKeyMutation(request: Request): Promise<Response> {
	const refusal = apiRequestRefusal(request);
	if (refusal) return response({ message: refusal }, 403);
	if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") return response({ message: "Expected JSON." }, 415);
	try {
		const body = await readBoundedJson(request, 32 * 1024);
		if (!body || typeof body !== "object" || Array.isArray(body)) return response({ message: "Invalid credential request." }, 400);
		const { baseUrl, key } = body as Record<string, unknown>;
		const normalized = typeof baseUrl === "string" ? normalizeBaseUrl(baseUrl) : "";
		// Re-read only after the body arrives: no asynchronous gap between
		// confirming the current endpoint and binding its credential.
		if (!normalized || normalized !== currentBaseUrl()) return response({ message: "Save the custom transcription URL first, then enter its key." }, 409);
		if (request.signal.aborted) return response({ message: "Credential request cancelled." }, 499);
		if (request.method === "PUT") {
			const trimmed = typeof key === "string" ? key.trim() : "";
			if (!/^[!-~]{1,8192}$/.test(trimmed)) return response({ message: "Enter a valid non-empty API key." }, 400);
			writeCustomSttAuth({ baseUrl: normalized, key: trimmed });
		} else if (request.method === "DELETE") {
			clearCustomSttKey();
		} else return response({ message: "Unsupported method." }, 405);
		return response({ keyPresent: Boolean(customSttKey(normalized)) });
	} catch (error) {
		if (error instanceof SttBodyLimitError) return response({ message: "Credential request is too large." }, 413);
		if (error instanceof SyntaxError) return response({ message: "Invalid JSON." }, 400);
		return response({ message: "Unable to save the custom transcription credential." }, 500);
	}
}
