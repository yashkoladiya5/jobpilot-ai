import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  analysisIdParamSchema,
  jobDescriptionOnlySchema,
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
});
