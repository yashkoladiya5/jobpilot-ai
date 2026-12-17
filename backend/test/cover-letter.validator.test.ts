import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  adjustToneSchema,
  coverLetterIdParamSchema,
  generateCoverLetterSchema,
  updateCoverLetterSchema,
} from "../src/validators/cover-letter.validator";

describe("Cover Letter Validators Unit Tests", () => {
  const validGenerate = {
    body: {
      resumeId: "resume-1",
      jobDescription: "We are hiring a senior Flutter engineer.",
      jobId: "job-1",
      tone: "professional",
    },
  };

  it("generateCoverLetterSchema accepts a valid payload", () => {
    assert.equal(generateCoverLetterSchema.safeParse(validGenerate).success, true);
  });

  it("treats a blank optional jobId as absent", () => {
    const parsed = generateCoverLetterSchema.safeParse({
      body: { ...validGenerate.body, jobId: "   " },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.body.jobId, undefined);
    }
    const oversized = generateCoverLetterSchema.safeParse({
      body: { ...validGenerate.body, jobId: "x".repeat(65) },
    });
    assert.equal(oversized.success, false);
  });

  it("normalizes tone case and surrounding whitespace", () => {
    const parsed = generateCoverLetterSchema.safeParse({
      body: {
        ...validGenerate.body,
        tone: "  ENTHUSIASTIC ",
      },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.body.tone, "enthusiastic");
    }
  });

  it("rejects unsupported tones and missing resume ids", () => {
    const badTone = {
      body: { ...validGenerate.body, tone: "sarcastic" },
    };
    assert.equal(generateCoverLetterSchema.safeParse(badTone).success, false);

    const missingResume = {
      body: {
        jobDescription: validGenerate.body.jobDescription,
      },
    };
    assert.equal(
      generateCoverLetterSchema.safeParse(missingResume).success,
      false
    );
  });

  it("rejects empty or oversized job descriptions", () => {
    const empty = {
      body: { resumeId: "resume-1", jobDescription: "   " },
    };
    assert.equal(generateCoverLetterSchema.safeParse(empty).success, false);

    const oversized = {
      body: { resumeId: "resume-1", jobDescription: "x".repeat(20001) },
    };
    assert.equal(generateCoverLetterSchema.safeParse(oversized).success, false);
  });

  it("updateCoverLetterSchema requires non-empty letter text", () => {
    const valid = { body: { coverLetterText: "Dear hiring manager," } };
    assert.equal(updateCoverLetterSchema.safeParse(valid).success, true);

    const blank = { body: { coverLetterText: "   " } };
    assert.equal(updateCoverLetterSchema.safeParse(blank).success, false);
  });

  it("adjustToneSchema rejects an empty tone", () => {
    assert.equal(adjustToneSchema.safeParse({ body: { tone: "" } }).success, false);
  });

  it("coverLetterIdParamSchema bounds the route id", () => {
    assert.equal(
      coverLetterIdParamSchema.safeParse({ params: { id: "letter-1" } }).success,
      true
    );
    assert.equal(
      coverLetterIdParamSchema.safeParse({ params: { id: "" } }).success,
      false
    );
    assert.equal(
      coverLetterIdParamSchema.safeParse({ params: { id: "x".repeat(65) } })
        .success,
      false
    );
  });
});
