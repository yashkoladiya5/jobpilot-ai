import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { JobAnalysisService } from "../src/services/ai/job-analysis.service";
import { ApiError } from "../src/utils/ApiError";

describe("JobAnalysisService rewrite tone regression guards", () => {
  const service = new JobAnalysisService();
  const letter =
    "Hello team, I would love to bring my engineering experience to this role and help ship reliable software.";

  it("still rejects unsupported tones before formatting a prompt", async () => {
    await assert.rejects(
      () => service.rewriteCoverLetterTone("user-1", letter, "sarcastic"),
      (error: unknown) => error instanceof ApiError && error.statusCode === 400,
    );
  });

  it("accepts the maximum allowed cover letter length", async () => {
    const maxLengthLetter = letter.padEnd(20_000, "a");
    const result = await service.rewriteCoverLetterTone(
      "user-1",
      maxLengthLetter,
      "professional",
    );
    assert.equal(result.requestedTone, "professional");
  });

  it("keeps every supported tone normalized to lowercase", async () => {
    for (const tone of ["ENTHUSIASTIC", " Confident ", "Humorous", "Formal"]) {
      const result = await service.rewriteCoverLetterTone(
        "user-1",
        letter,
        tone,
      );
      assert.equal(result.requestedTone, tone.trim().toLowerCase());
      assert.equal(
        result.rewrittenCoverLetter.includes(tone.trim()),
        false,
        "raw mixed-case tone leaks into output",
      );
    }
  });
});
