import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	attachFirstUseJargonGlosses,
	computeMicroNoveltySuggestion,
	createAutonomyProposal,
	extractEarnedProofCheckpoint,
	parseAdhdCueMessage,
	resolveAutonomyProposal,
	validateDeceptiveOpener,
	validateEarnedProofCheckpoint,
	validateOpeningProbeItemCount,
} from "../src/core/adhd-cues.ts";
import { effectivePromptSegments, listAdhdSourceSegments } from "../src/agent/prompt-segments.ts";
import { composeInstructions } from "../src/agent/teacher-agent.ts";

describe("T10 — ADHD Attention-Ergonomics UI, Cue Tokens & Additive Prompt Profile (REQ-017, REQ-018, REQ-019)", () => {
	it("Fixture 1: first-use jargon gloss idempotency — attaches inline plain-language gloss on 1st use, never duplicates on 2nd use", () => {
		const turn1 = attachFirstUseJargonGlosses(
			"Java generics are not reified, and the JVM identifies overloads by method descriptor.",
			[],
		);
		assert.equal(turn1.newlyGlossed.length, 2);
		assert.match(turn1.annotatedText, /reified \(type information still present at runtime/i);
		assert.match(turn1.annotatedText, /method descriptor \(JVM signature encoding/i);
		assert.ok(turn1.seenTerms.includes("reified"));
		assert.ok(turn1.seenTerms.includes("method descriptor"));

		// Second occurrence in same session: MUST NOT re-clutter with duplicate gloss
		const turn2 = attachFirstUseJargonGlosses(
			"Because T is not reified, the erased method descriptor uses Object.",
			turn1.seenTerms,
		);
		assert.equal(turn2.newlyGlossed.length, 0);
		assert.equal(
			turn2.annotatedText,
			"Because T is not reified, the erased method descriptor uses Object.",
		);
	});

	it("Fixture 2: cue-token & split-layout parsing — renders structured blocks and honors user toggle splitLayout: false", () => {
		const raw = [
			"[TRAP CHECK] Static method dispatch ignores the runtime subclass.",
			"",
			"Broken token: `static` — predict what `Base b = new Sub(); b.ping();` prints.",
		].join("\n");

		const splitOn = parseAdhdCueMessage(raw, { splitLayout: true });
		assert.equal(splitOn.hasTrapCheck, true);
		assert.deepEqual(splitOn.brokenTokens, ["static"]);
		assert.equal(splitOn.verdictLine, "Static method dispatch ignores the runtime subclass.");
		assert.match(splitOn.actionBlock, /predict what/i);
		assert.equal(splitOn.splitLayoutActive, true);
		assert.deepEqual(
			splitOn.blocks.map((b) => b.kind),
			["trap_check", "verdict", "pinpoint", "action"],
		);

		// User toggle splitLayout: false disables rigid card chrome cleanly (EV-09)
		const splitOff = parseAdhdCueMessage(raw, { splitLayout: false });
		assert.equal(splitOff.splitLayoutActive, false);
		assert.equal(splitOff.blocks.length, 1);
		assert.equal(splitOff.blocks[0]!.kind, "plain");
	});

	it("Fixture 3: deceptive opener line-cap flags >10 lines and accepts <=10 lines (and opening probe <=3 items)", () => {
		const valid10Lines = Array.from({ length: 10 }, (_, i) => `int x${i} = ${i};`).join("\n");
		const passRes = validateDeceptiveOpener(`\`\`\`java\n${valid10Lines}\n\`\`\``);
		assert.equal(passRes.ok, true);
		assert.equal(passRes.lineCount, 10);

		const invalid11Lines = Array.from({ length: 11 }, (_, i) => `int x${i} = ${i};`).join("\n");
		const failRes = validateDeceptiveOpener(invalid11Lines);
		assert.equal(failRes.ok, false);
		assert.equal(failRes.lineCount, 11);
		assert.match(failRes.reason ?? "", /max 10/i);

		assert.equal(validateOpeningProbeItemCount(3), true);
		assert.equal(validateOpeningProbeItemCount(4), false);
	});

	it("Fixture 4: controllable autonomy guard keeps unconfirmed plan/timer mutations pending (never silent)", () => {
		const proposal = createAutonomyProposal({
			id: "prop_timer_1",
			kind: "timer_extend",
			summary: "Extend mission by 5 minutes to finish bytecode trace",
			payload: { extraMs: 300_000 },
			nowMs: 10_000,
		});
		assert.equal(proposal.status, "pending");
		assert.equal(proposal.applied, false);

		// Unconfirmed call returns pending without applying
		const stillPending = resolveAutonomyProposal(proposal, undefined, 11_000);
		assert.equal(stillPending.status, "pending");
		assert.equal(stillPending.applied, false);

		// Explicit rejection leaves applied: false
		const rejected = resolveAutonomyProposal(proposal, "reject", 12_000);
		assert.equal(rejected.status, "rejected");
		assert.equal(rejected.applied, false);

		// Only explicit confirmation marks applied: true
		const confirmed = resolveAutonomyProposal(proposal, "confirm", 12_500);
		assert.equal(confirmed.status, "confirmed");
		assert.equal(confirmed.applied, true);
		assert.equal(confirmed.resolvedAtMs, 12_500);
	});

	it("Fixture 5: earned-proof checkpoint (EX-02) accepts concrete provenCapability + realCodePayoff and rejects missing payoff or hollow praise", () => {
		const valid = validateEarnedProofCheckpoint({
			provenCapability: "You traced why invokestatic binds at compile time while invokevirtual dispatches on the runtime receiver.",
			realCodePayoff: "Prevents silent method-hiding bugs in Java utility hierarchies and mockable service facades.",
		});
		assert.equal(valid.ok, true);
		assert.equal(valid.noFakePraise, true);
		assert.deepEqual(valid.violations, []);

		// Missing realCodePayoff -> rejected
		const missingPayoff = validateEarnedProofCheckpoint({
			provenCapability: "You traced static dispatch.",
			realCodePayoff: "   ",
		});
		assert.equal(missingPayoff.ok, false);
		assert.ok(missingPayoff.violations.some((v) => /realCodePayoff/i.test(v)));

		// Hollow praise/flattery -> rejected
		for (const badText of [
			"Awesome job! You traced static dispatch.",
			"Great job! You caught the cast.",
			"You're so smart! That invariant holds.",
		]) {
			const praiseRes = validateEarnedProofCheckpoint({
				provenCapability: badText,
				realCodePayoff: "Avoids ClassCastException in generic collections.",
			});
			assert.equal(praiseRes.ok, false, `Expected hollow praise to fail: ${badText}`);
			assert.equal(praiseRes.noFakePraise, false);
		}

		const extractedValid = extractEarnedProofCheckpoint(
			"Next step.\n\n[EARNED PROOF]\nProven: You traced static vs virtual bytecode dispatch.\nReal-code payoff: Prevents silent method hiding in service classes.",
		);
		assert.ok(extractedValid.checkpoint);
		assert.equal(extractedValid.checkpoint.provenCapability, "You traced static vs virtual bytecode dispatch.");
		const extractedFlattery = extractEarnedProofCheckpoint(
			"[EARNED PROOF]\nProven: Great job! You are so smart!\nReal-code payoff: Faster debugging.",
		);
		assert.equal(extractedFlattery.checkpoint, null);
	});

	it("3-week micro-novelty cadence stays quiet before 21 days and rotates modality at >= 21 days", () => {
		const dayMs = 86_400_000;
		const early = computeMicroNoveltySuggestion({
			lastRotationMs: 0,
			nowMs: 20 * dayMs,
			currentModality: "voice_recall",
		});
		assert.equal(early.due, false);

		const due = computeMicroNoveltySuggestion({
			lastRotationMs: 0,
			nowMs: 21 * dayMs,
			currentModality: "voice_recall",
		});
		assert.equal(due.due, true);
		assert.equal(due.suggestedModality, "bytecode_javap_demo");
		assert.ok(due.message && due.message.length > 0);
	});

	it("additive ADHD prompt profile is strictly opt-in (default prompts untouched when adhdMode is false)", () => {
		const adhdSegments = listAdhdSourceSegments();
		assert.deepEqual(
			adhdSegments.map((s) => s.path),
			["adhd/10-voice-ergonomics.md", "adhd/20-java-opener.md"],
		);

		const defaultTeacherSegs = effectivePromptSegments("teacher", {});
		assert.equal(defaultTeacherSegs.some((s) => s.path.startsWith("adhd/")), false);

		const adhdTeacherSegs = effectivePromptSegments("teacher", {}, { adhdMode: true });
		assert.equal(adhdTeacherSegs.some((s) => s.path === "adhd/10-voice-ergonomics.md"), true);
		assert.equal(adhdTeacherSegs.some((s) => s.path === "adhd/20-java-opener.md"), true);

		const defaultPrompt = composeInstructions("teacher", {}, false, false);
		const adhdPrompt = composeInstructions("teacher", {}, false, true);
		assert.equal(defaultPrompt.includes("[TRAP CHECK]"), false);
		assert.equal(adhdPrompt.includes("[TRAP CHECK]"), true);
		assert.ok(adhdPrompt.startsWith(defaultPrompt), "ADHD profile must be strictly additive");
	});
});
