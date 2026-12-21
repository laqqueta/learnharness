import { validateJavaVerificationRequest } from "@/src/core";
import { runJavaVerification } from "@/src/server";

export async function POST(request: Request): Promise<Response> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return Response.json({ error: "Invalid JSON request body." }, { status: 400 });
	}

	const validated = validateJavaVerificationRequest(body);
	if (!validated.ok) {
		return Response.json({ error: validated.error }, { status: validated.status });
	}

	const result = await runJavaVerification(validated.request);
	return Response.json(result, { status: 200 });
}
