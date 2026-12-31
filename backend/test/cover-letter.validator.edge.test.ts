import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  adjustToneSchema,
  coverLetterListQuerySchema,
  generateCoverLetterSchema,
  updateCoverLetterSchema,
} from "../src/validators/cover-letter.validator";

describe("Cover letter validator boundary cases", () => {
  it("rejects control characters in free-text bodies", () => {
    const generated = generateCoverLetterSchema.safeParse({
      body: {
        resumeId: "resume-1",
        jobDescription: "Hiring an engineer\u0000with bad bytes",
      },
    });
    assert.equal(generated.success, false);

    const updated = updateCoverLetterSchema.safeParse({
      body: { coverLetterText: "Dear team,\u0007please review." },
    });
    assert.equal(updated.success, false);
  });

  it("enforces the update text ceiling and tone allowlist", () => {
    assert.equal(
      updateCoverLetterSchema.safeParse({
        body: { coverLetterText: "x".repeat(50001) },
      }).success,
      false,
    );
    assert.equal(
      updateCoverLetterSchema.safeParse({
        body: { coverLetterText: "Valid body", tone: "pirate" },
      }).success,
      false,
    );
    assert.equal(
      updateCoverLetterSchema.safeParse({ body: {} }).success,
      false,
    );
  });

  it("rejects non-string and unsupported adjust-tone values", () => {
    for (const tone of [123, null, ["formal"], "   ", "sarcastic"]) {
      assert.equal(
        adjustToneSchema.safeParse({ body: { tone } }).success,
        false,
        `tone=${JSON.stringify(tone)} should be rejected`,
      );
    }
  });

  it("rejects negative and fractional string limits on the list query", () => {
    for (const limit of ["-1", "1.5", "1e1", "0x10", "  "]) {
      const parsed = coverLetterListQuerySchema.safeParse({ query: { limit } });
      if (limit === "  ") {
        assert.equal(parsed.success, true);
      } else {
        assert.equal(
          parsed.success,
          false,
          `limit=${JSON.stringify(limit)} should be rejected`,
        );
      }
    }
  });
});
