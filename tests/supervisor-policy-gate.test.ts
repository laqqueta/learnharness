import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
	applyFallbackRedaction,
	countProseWords,
	evaluatePolicyGate,
	REDACTION_MARKER,
} from "../src/core/index.ts";

describe("T2: Deterministic Post-Output Policy Gate & Leak Detector", () => {
	it("Fixture 1: leaked answer fixture blocked at H2 with ANSWER_LEAK_EXACT, allowed at H7", () => {
		const modelSolution = [
			"public static void main(String[] args) {",
			"    int left = 0, right = nums.length - 1;",
			"    while (left <= right) {",
			"        int mid = left + (right - left) / 2;",
			"        if (nums[mid] == target) return mid;",
			"    }",
			"}",
		].join("\n");

		const leakingDraft = [
			"Check the midpoint calculation.",
			"",
			"```java",
			"int mid = left + (right - left) / 2;",
			"```",
			"",
			"Does that prevent overflow?",
		].join("\n");

		const blocked = evaluatePolicyGate({
			draftText: leakingDraft,
			rungCeiling: "H2",
			modelSolution,
			turnIndex: 2,
			adhdMode: true,
		});
		assert.equal(blocked.passed, false);
		assert.ok(
			blocked.violations.some((v) => v.code === "ANSWER_LEAK_EXACT"),
			`Expected ANSWER_LEAK_EXACT, got: ${JSON.stringify(blocked.violations)}`,
		);

		// Same draft at H7 (explicit surrender reveal) passes
		const allowedAtH7 = evaluatePolicyGate({
			draftText: leakingDraft,
			rungCeiling: "H7",
			modelSolution,
			turnIndex: 2,
			adhdMode: true,
		});
		assert.equal(allowedAtH7.passed, true);
		assert.equal(allowedAtH7.violations.length, 0);
	});

	it("Fixture 2: word-limit & fenced code-exemption boundary (125w + 8-line Java block passes; 126w fails)", () => {
		const words125 = Array.from({ length: 125 }, (_, i) => `word${i + 1}`).join(" ");
		const javaBlock8Lines = [
			"```java",
			"class Demo {",
			"    static int count = 0;",
			"    void inc() {",
			"        count++;",
			"    }",
			"    int get() { return count; }",
			"    // 8th line inside fence",
			"}",
			"```",
		].join("\n");

		const atLimit = evaluatePolicyGate({
			draftText: `${words125}\n\n${javaBlock8Lines}`,
			rungCeiling: "H1",
			turnIndex: 2,
			adhdMode: true,
		});
		assert.equal(atLimit.wordCount, 125);
		assert.equal(atLimit.passed, true);

		const words126 = `${words125} overflow`;
		const overLimit = evaluatePolicyGate({
			draftText: `${words126}\n\n${javaBlock8Lines}`,
			rungCeiling: "H1",
			turnIndex: 2,
			adhdMode: true,
		});
		assert.equal(overLimit.wordCount, 126);
		assert.equal(overLimit.passed, false);
		assert.ok(overLimit.violations.some((v) => v.code === "WORD_LIMIT_EXCEEDED"));

		// Fenced code blocks > 10 lines are NOT exempt from the 125-word ceiling (REQ-003)
		const javaBlock12Lines = [
			"```java",
			...Array.from({ length: 12 }, (_, i) => `int value${i} = computeStep${i}(alpha, beta, gamma, delta, epsilon, zeta, eta, theta, iota, kappa);`),
			"```",
		].join("\n");
		const bloatedCode = evaluatePolicyGate({
			draftText: `${words125}\n\n${javaBlock12Lines}`,
			rungCeiling: "H1",
			turnIndex: 2,
			adhdMode: true,
		});
		assert.equal(bloatedCode.passed, false);
		assert.ok(bloatedCode.violations.some((v) => v.code === "WORD_LIMIT_EXCEEDED"));
	});

	it("Fixture 3: multi-question & split-layout boundary (2 questions -> MULTI_QUESTION_TURN; unseparated verdict+action -> MIXED_VERDICT_ACTION)", () => {
		const multiQ = evaluatePolicyGate({
			draftText: "Why? And what happens next?",
			rungCeiling: "H1",
			turnIndex: 2,
			adhdMode: true,
		});
		assert.equal(multiQ.passed, false);
		assert.equal(multiQ.questionCount, 2);
		assert.ok(multiQ.violations.some((v) => v.code === "MULTI_QUESTION_TURN"));

		// Verdict + action in the same paragraph without blank line
		const mixed = evaluatePolicyGate({
			draftText: "Not quite — line 3 shadows the static field. Check which variable `x` refers to?",
			rungCeiling: "H2",
			turnIndex: 2,
			adhdMode: true,
		});
		assert.equal(mixed.passed, false);
		assert.ok(mixed.violations.some((v) => v.code === "MIXED_VERDICT_ACTION"));

		// Separated by blank line passes cleanly
		const split = evaluatePolicyGate({
			draftText: "Not quite — line 3 shadows the static field.\n\nWhich variable does `x` refer to?",
			rungCeiling: "H2",
			turnIndex: 2,
			adhdMode: true,
		});
		assert.equal(split.passed, true);
	});

	it("Fixture 4: sycophantic opener blocked with SYCOPHANTIC_OPENER", () => {
		const res = evaluatePolicyGate({
			draftText: "Great try! Now check line 3?",
			rungCeiling: "H2",
			turnIndex: 2,
			adhdMode: true,
		});
		assert.equal(res.passed, false);
		assert.ok(res.violations.some((v) => v.code === "SYCOPHANTIC_OPENER"));
	});

	it("Fixture 5: Turn-1 spoiler outline blocked with TURN1_OUTLINE_SPOILER", () => {
		const res = evaluatePolicyGate({
			draftText: "Step 1: inspect the reference. Step 2: check the virtual table. Therefore the final answer is Dynamic Dispatch.",
			rungCeiling: "H0",
			turnIndex: 1,
			adhdMode: true,
		});
		assert.equal(res.passed, false);
		assert.ok(res.violations.some((v) => v.code === "TURN1_OUTLINE_SPOILER"));
	});

	it("Fixture 6: deterministic fallback redaction guarantees <= 125 words and replaces leaked span with [REDACTED: solve step first]", () => {
		const modelSolution = "return left + (right - left) / 2;";
		const bloatedLeakingDraft = [
			"Great try!",
			Array.from({ length: 140 }, (_, i) => `prose${i + 1}`).join(" "),
			"```java",
			"return left + (right - left) / 2;",
			"```",
			"Why did that overflow? And what would happen with negative inputs?",
		].join("\n\n");

		const check = evaluatePolicyGate({
			draftText: bloatedLeakingDraft,
			rungCeiling: "H2",
			modelSolution,
			turnIndex: 2,
			adhdMode: true,
		});
		assert.equal(check.passed, false);

		const redacted = applyFallbackRedaction(bloatedLeakingDraft, check.violations, {
			modelSolution,
		});
		assert.ok(
			countProseWords(redacted) <= 125,
			`Expected <= 125 prose words after fallback, got ${countProseWords(redacted)}`,
		);
		assert.ok(
			redacted.includes(REDACTION_MARKER),
			`Expected redaction marker "${REDACTION_MARKER}" in: ${redacted}`,
		);
		assert.equal(redacted.includes("return left + (right - left) / 2;"), false);
	});
});
