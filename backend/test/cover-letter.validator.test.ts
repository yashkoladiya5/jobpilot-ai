import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  adjustToneSchema,
  coverLetterIdParamSchema,
  coverLetterListQuerySchema,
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

  it("coverLetterListQuerySchema normalizes the tone and coerces the bounded limit", () => {
    const parsed = coverLetterListQuerySchema.safeParse({
      query: { tone: "  CONFIDENT ", limit: "25" },
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.query.tone, "confident");
      assert.equal(parsed.data.query.limit, 25);
    }

    const empty = coverLetterListQuerySchema.safeParse({ query: {} });
    assert.equal(empty.success, true);
    if (empty.success) {
      assert.equal(empty.data.query.tone, undefined);
      assert.equal(empty.data.query.limit, undefined);
    }
  });

  it("coverLetterListQuerySchema rejects unsupported tones and invalid limits", () => {
    for (const limit of [0, 101, 2.5, "many"]) {
      assert.equal(
        coverLetterListQuerySchema.safeParse({ query: { limit } }).success,
        false,
        `limit=${String(limit)} should be rejected`
      );
    }
    assert.equal(
      coverLetterListQuerySchema.safeParse({ query: { tone: "sarcastic" } }).success,
      false
    );
  });

  it("coverLetterListQuerySchema treats blank filters as absent and trims padded digits", () => {
    const blank = coverLetterListQuerySchema.safeParse({
      query: { tone: "   ", limit: "   " },
    });
    assert.equal(blank.success, true);
    if (blank.success) {
      assert.equal(blank.data.query.tone, undefined);
      assert.equal(blank.data.query.limit, undefined);
    }

    const padded = coverLetterListQuerySchema.safeParse({
      query: { tone: "  CONFIDENT ", limit: " 25 " },
    });
    assert.equal(padded.success, true);
    if (padded.success) {
      assert.equal(padded.data.query.tone, "confident");
      assert.equal(padded.data.query.limit, 25);
    }
  });

  it("coverLetterListQuerySchema rejects non-decimal limit coercions", () => {
    for (const limit of ["0x10", "1e2", true, [25], null]) {
      assert.equal(
        coverLetterListQuerySchema.safeParse({ query: { limit } }).success,
        false,
        `limit=${JSON.stringify(limit)} should be rejected`,
      );
    }
  });

  it("update and adjust-tone schemas normalize the supported tone", () => {
    const update = updateCoverLetterSchema.safeParse({
      body: { coverLetterText: "Updated letter body", tone: "  FORMAL " },
    });
    assert.equal(update.success, true);
    if (update.success) {
      assert.equal(update.data.body.tone, "formal");
    }

    const adjust = adjustToneSchema.safeParse({ body: { tone: "HUMOROUS" } });
    assert.equal(adjust.success, true);
    if (adjust.success) {
      assert.equal(adjust.data.body.tone, "humorous");
    }
  });
});
