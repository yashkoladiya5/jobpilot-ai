import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  coverLetterGrammarSchema,
  documentTextSchema,
  jobTitleMatchSchema,
  keywordDensitySchema,
  keywordGapSchema,
  targetRoleSchema,
  trackResumeViewSchema,
} from "../src/validators/resume.validator";

describe("Resume analysis body validators", () => {
  it("documentTextSchema requires bounded text free of control characters", () => {
    assert.equal(
      documentTextSchema.safeParse({ body: { documentText: "A valid resume" } }).success,
      true,
    );
    assert.equal(
      documentTextSchema.safeParse({ body: { documentText: "  " } }).success,
      false,
    );
    assert.equal(
      documentTextSchema.safeParse({ body: {} }).success,
      false,
    );
    // Oversized documents would pin the event loop in regex-heavy analysis.
    assert.equal(
      documentTextSchema.safeParse({ body: { documentText: "x".repeat(20001) } })
        .success,
      false,
    );
    assert.equal(
      documentTextSchema.safeParse({ body: { documentText: "ok\u0000text" } })
        .success,
      false,
    );
  });

  it("trackResumeViewSchema treats a blank source as absent", () => {
    assert.equal(trackResumeViewSchema.safeParse({ body: {} }).success, true);
    const parsed = trackResumeViewSchema.safeParse({ body: { source: "  " } });
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.body.source, undefined);
    }
    assert.equal(
      trackResumeViewSchema.safeParse({ body: { source: "s".repeat(101) } })
        .success,
      false,
    );
  });

  it("jobTitleMatchSchema and targetRoleSchema bound the free text", () => {
    assert.equal(
      jobTitleMatchSchema.safeParse({ body: { jobTitle: "Staff Engineer" } }).success,
      true,
    );
    assert.equal(
      jobTitleMatchSchema.safeParse({ body: { jobTitle: "t".repeat(201) } }).success,
      false,
    );
    assert.equal(
      targetRoleSchema.safeParse({ body: { targetRole: "Product Manager" } }).success,
      true,
    );
    assert.equal(
      targetRoleSchema.safeParse({ body: { targetRole: "" } }).success,
      false,
    );
  });

  it("coverLetterGrammarSchema enforces the 50-character analysis minimum", () => {
    const short = "Too short";
    assert.equal(
      coverLetterGrammarSchema.safeParse({ body: { coverLetterText: short } })
        .success,
      false,
    );
    const long = "a".repeat(50);
    assert.equal(
      coverLetterGrammarSchema.safeParse({ body: { coverLetterText: long } })
        .success,
      true,
    );
    assert.equal(
      coverLetterGrammarSchema.safeParse({
        body: { coverLetterText: "x".repeat(50001) },
      }).success,
      false,
    );
  });

  it("keyword schemas require a real array of bounded phrases", () => {
    assert.equal(
      keywordDensitySchema.safeParse({
        body: { documentText: "Some text", targetKeywords: ["leadership", "agile"] },
      }).success,
      true,
    );
    // A non-array payload used to crash the service with a 500.
    assert.equal(
      keywordDensitySchema.safeParse({
        body: { documentText: "Some text", targetKeywords: "leadership" },
      }).success,
      false,
    );
    assert.equal(
      keywordDensitySchema.safeParse({
        body: { documentText: "Some text", targetKeywords: [] },
      }).success,
      false,
    );
    assert.equal(
      keywordDensitySchema.safeParse({
        body: {
          documentText: "Some text",
          targetKeywords: Array.from({ length: 21 }, (_, i) => `k${i}`),
        },
      }).success,
      false,
    );
    assert.equal(
      keywordGapSchema.safeParse({
        body: { documentText: "Some text", jobKeywords: [{ keyword: "x" }] },
      }).success,
      false,
    );
    assert.equal(
      keywordGapSchema.safeParse({
        body: { documentText: "Some text", jobKeywords: ["a".repeat(101)] },
      }).success,
      false,
    );
  });
});