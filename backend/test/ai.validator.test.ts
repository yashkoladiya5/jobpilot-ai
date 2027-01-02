import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  analysisIdParamSchema,
  jobDescriptionOnlySchema,
  resignationLetterSchema,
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
  it("resignationLetterSchema rejects impossible ISO last-day dates", () => {
    const base = { companyName: "Acme", lastDay: "2025-05-01" };
    assert.equal(resignationLetterSchema.safeParse({ body: base }).success, true);
    assert.equal(
      resignationLetterSchema.safeParse({ body: { ...base, lastDay: "May 1, 2025" } }).success,
      true
    );
    for (const bad of ["2025-02-30", "2025-13-01", "not a date"]) {
      assert.equal(
        resignationLetterSchema.safeParse({ body: { ...base, lastDay: bad } }).success,
        false,
        `lastDay=${bad} should be rejected`
      );
    }
  });

  it("resignationLetterSchema rejects bare numeric last-day values", () => {
    for (const bad of ["1", "2025", "12345", " 2025 "]) {
      assert.equal(
        resignationLetterSchema.safeParse({
          body: { companyName: "Acme", lastDay: bad },
        }).success,
        false,
        `lastDay=${bad} should be rejected`,
      );
    }
    assert.equal(
      resignationLetterSchema.safeParse({
        body: { companyName: "Acme", lastDay: "2025-05-01", tone: "  professional  " },
      }).success,
      true,
    );
  });

  it("aiListQuerySchema bounds page and limit coercions", () => {
    const { aiListQuerySchema } = require("../src/validators/ai.validator") as typeof import("../src/validators/ai.validator");
    assert.equal(aiListQuerySchema.safeParse({ query: {} }).success, true);
    assert.equal(aiListQuerySchema.safeParse({ query: { page: "1", limit: "100" } }).success, true);
    assert.equal(aiListQuerySchema.safeParse({ query: { page: "0" } }).success, false);
    assert.equal(aiListQuerySchema.safeParse({ query: { page: "501" } }).success, false);
    assert.equal(aiListQuerySchema.safeParse({ query: { limit: "101" } }).success, false);
    assert.equal(aiListQuerySchema.safeParse({ query: { limit: "1.5" } }).success, false);
    assert.equal(aiListQuerySchema.safeParse({ query: { page: "1e2" } }).success, false);
  });

  it("salaryNegotiationSchema enforces finite bounds and a positive offer", () => {
    const { salaryNegotiationSchema } = require("../src/validators/ai.validator") as typeof import("../src/validators/ai.validator");
    assert.equal(
      salaryNegotiationSchema.safeParse({
        body: { currentSalary: 0, offeredSalary: 1 },
      }).success,
      true,
    );
    assert.equal(
      salaryNegotiationSchema.safeParse({
        body: { currentSalary: 50, offeredSalary: 0 },
      }).success,
      false,
    );
    assert.equal(
      salaryNegotiationSchema.safeParse({
        body: { currentSalary: -1, offeredSalary: 100 },
      }).success,
      false,
    );
    assert.equal(
      salaryNegotiationSchema.safeParse({
        body: { currentSalary: 50, offeredSalary: 1_000_000_001 },
      }).success,
      false,
    );
  });
});
