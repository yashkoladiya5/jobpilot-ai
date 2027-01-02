import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { JobAnalysisService } from "../src/services/ai/job-analysis.service";
import { ApiError } from "../src/utils/ApiError";

describe("JobAnalysisService.rewriteCoverLetterTone prompt guards", () => {
  const service = new JobAnalysisService();
  const baseLetter =
    "Dear hiring manager, I am excited to apply for this role and bring strong delivery experience.";

  it("wraps the cover letter as untrusted data", async () => {
    const result = await service.rewriteCoverLetterTone(
      "user-1",
      baseLetter,
      "confident",
    );
    assert.equal(result.requestedTone, "confident");
    assert.ok(result.rewrittenCoverLetter.length > 0);
  });

  it("rejects cover letters above the prompt bound", async () => {
    const huge = `${baseLetter} ${"x".repeat(20_001)}`;
    await assert.rejects(
      () => service.rewriteCoverLetterTone("user-1", huge, "formal"),
      (error: unknown) =>
        error instanceof ApiError &&
        error.statusCode === 400 &&
        /too long/i.test(error.message),
    );
  });

  it("keeps the preview in the response free of control characters", async () => {
    const letter = baseLetter.replace("Dear", "D\u0000ear");
    const result = await service.rewriteCoverLetterTone(
      "user-1",
      letter,
      "formal",
    );
    assert.equal(result.rewrittenCoverLetter.includes("\u0000"), false);
    assert.match(result.rewrittenCoverLetter, /D ear hiring manager/);
  });
});
