import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  analysisIdParamSchema,
  jobDescriptionOnlySchema,
  rewriteToneSchema,
} from "../src/validators/ai.validator";

describe("AI Request Validators Unit Tests", () => {
  it("jobDescriptionOnlySchema requires a non-empty bounded description", () => {
    assert.equal(
      jobDescriptionOnlySchema.safeParse({
        body: { jobDescription: "We are hiring a Flutter engineer." },
      }).success,
      true
    );
    assert.equal(
      jobDescriptionOnlySchema.safeParse({ body: { jobDescription: "   " } })
        .success,
      false
    );
    assert.equal(
      jobDescriptionOnlySchema.safeParse({
        body: { jobDescription: "x".repeat(20001) },
      }).success,
      false
    );
  });

  it("analysisIdParamSchema accepts a trimmed id and rejects bad ones", () => {
    const parsed = analysisIdParamSchema.safeParse({
      params: { analysisId: "  analysis-1  " },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.params.analysisId, "analysis-1");
    }

    assert.equal(
      analysisIdParamSchema.safeParse({ params: { analysisId: "" } }).success,
      false
    );
    assert.equal(
      analysisIdParamSchema.safeParse({
        params: { analysisId: "x".repeat(65) },
      }).success,
      false
    );
  });
  it("rewriteToneSchema accepts the same tones as cover letter generation", () => {
    for (const tone of ["professional", "enthusiastic", "confident", "humorous", "formal"]) {
      assert.equal(
        rewriteToneSchema.safeParse({
          body: {
            currentCoverLetter: "Dear hiring manager, ".repeat(4),
            targetTone: `  ${tone.toUpperCase()} `,
          },
        }).success,
        true,
        `tone=${tone} should be accepted`
      );
    }
    assert.equal(
      rewriteToneSchema.safeParse({
        body: {
          currentCoverLetter: "Dear hiring manager, ".repeat(4),
          targetTone: "sarcastic",
        },
      }).success,
      false
    );
  });
});
