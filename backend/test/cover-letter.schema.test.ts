import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { coverLetterSchema } from "../src/services/ai/schemas/cover-letter.schema";

const baseLetter = () => ({
  coverLetter:
    "Dear Hiring Manager,\n\nI built reliable systems and delivered measurable results for my team. ".repeat(3),
  keyHighlights: ["TypeScript", "SQL"],
  tone: "professional",
  wordCount: 120,
});

describe("coverLetterSchema output contract", () => {
  it("accepts a valid generated cover letter", () => {
    assert.equal(coverLetterSchema.safeParse(baseLetter()).success, true);
  });

  it("rejects tones outside the supported allowlist", () => {
    // The fallback string branch used to accept any 2-40 character tone, so a
    // model reply like "pirate" bypassed the service's tone contract.
    for (const tone of ["pirate", "sarcastic", "xx", "not a real tone"]) {
      const parsed = coverLetterSchema.safeParse({ ...baseLetter(), tone });
      assert.equal(parsed.success, false, `tone ${tone} should be rejected`);
    }
  });

  it("trims and lowercases a supported tone before validation", () => {
    const parsed = coverLetterSchema.safeParse({
      ...baseLetter(),
      tone: "  CONFIDENT ",
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.tone, "confident");
    }
  });

  it("trims the letter before enforcing the 100 character floor", () => {
    const paddedTooShort = " ".repeat(30) + "a".repeat(99);
    assert.equal(
      coverLetterSchema.safeParse({ ...baseLetter(), coverLetter: paddedTooShort })
        .success,
      false,
    );

    const paddedValid = " ".repeat(20) + "a".repeat(100) + " ".repeat(20);
    const parsed = coverLetterSchema.safeParse({
      ...baseLetter(),
      coverLetter: paddedValid,
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.coverLetter, "a".repeat(100));
    }
  });

  it("deduplicates highlights case-insensitively and bounds the fields", () => {
    const parsed = coverLetterSchema.safeParse({
      ...baseLetter(),
      keyHighlights: [" React ", "react", "TypeScript", "typescript"],
      wordCount: 120,
    });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.deepEqual(parsed.data.keyHighlights, ["React", "TypeScript"]);
    }

    assert.equal(
      coverLetterSchema.safeParse({
        ...baseLetter(),
        keyHighlights: ["1", "2", "3", "4", "5", "6"],
      }).success,
      false,
    );
    assert.equal(
      coverLetterSchema.safeParse({ ...baseLetter(), wordCount: 49 }).success,
      false,
    );
    assert.equal(
      coverLetterSchema.safeParse({ ...baseLetter(), wordCount: 1001 }).success,
      false,
    );
  });

  it("rejects fractional word counts, malformed highlights and oversized letters", () => {
    assert.equal(
      coverLetterSchema.safeParse({ ...baseLetter(), wordCount: 120.5 }).success,
      false,
    );
    assert.equal(
      coverLetterSchema.safeParse({ ...baseLetter(), keyHighlights: ["a", "SQL"] })
        .success,
      false,
    );
    assert.equal(
      coverLetterSchema.safeParse({
        ...baseLetter(),
        keyHighlights: ["SQL", "x".repeat(201)],
      }).success,
      false,
    );
    assert.equal(
      coverLetterSchema.safeParse({
        ...baseLetter(),
        coverLetter: "a".repeat(5001),
      }).success,
      false,
    );
  });
});
