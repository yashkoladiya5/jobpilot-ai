import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  aiJobIdParamSchema,
  aiListQuerySchema,
  aiMatchIdParamSchema,
  aiResumeIdParamSchema,
  aiSessionIdParamSchema,
  analyzeJobBodySchema,
  highlightKeywordsSchema,
  jobDescriptionOnlySchema,
  matchResumeJobSchema,
  resignationLetterSchema,
  rewriteToneSchema,
  salaryNegotiationSchema,
  submitAnswerSchema,
  workStyleFitSchema,
} from "../src/validators/ai.validator";

describe("AI validator optional and boundary field branches", () => {
  it("allows an absent optional jobId param but rejects blank and invalid ids", () => {
    assert.equal(aiJobIdParamSchema.safeParse({ params: {} }).success, true);
    const trimmed = aiJobIdParamSchema.safeParse({ params: { jobId: "  job-1  " } });
    assert.equal(trimmed.success, true);
    if (trimmed.success) {
      assert.equal(trimmed.data.params.jobId, "job-1");
    }
    for (const jobId of ["", "   ", "job/1", "job 1", "x".repeat(65)]) {
      assert.equal(
        aiJobIdParamSchema.safeParse({ params: { jobId } }).success,
        false,
        `jobId=${jobId}`,
      );
    }
  });

  it("validates every other path identifier schema and trims values", () => {
    assert.equal(
      aiResumeIdParamSchema.safeParse({ params: { resumeId: "  res_1  " } }).success,
      true,
    );
    assert.equal(aiResumeIdParamSchema.safeParse({ params: { resumeId: " " } }).success, false);
    assert.equal(aiSessionIdParamSchema.safeParse({ params: {} }).success, false);
    assert.equal(aiMatchIdParamSchema.safeParse({ params: { matchId: "m/1" } }).success, false);
  });

  it("analyzeJobBodySchema collapses blank optional jobId values to undefined", () => {
    for (const jobId of ["", "   ", undefined]) {
      const parsed = analyzeJobBodySchema.safeParse({
        body: { jobDescription: "A role.", jobId },
      });
      assert.equal(parsed.success, true);
      if (parsed.success) {
        assert.equal(parsed.data.body.jobId, undefined);
      }
    }
    const trimmed = analyzeJobBodySchema.safeParse({
      body: { jobDescription: "A role.", jobId: "  job-9  " },
    });
    assert.equal(trimmed.success, true);
    if (trimmed.success) {
      assert.equal(trimmed.data.body.jobId, "job-9");
    }
    assert.equal(
      analyzeJobBodySchema.safeParse({
        body: { jobDescription: "Bad\u0001role" },
      }).success,
      false,
    );
  });

  it("matchResumeJobSchema and submitAnswerSchema enforce trimmed bounds", () => {
    assert.equal(
      matchResumeJobSchema.safeParse({
        body: { resumeId: "  res-1 ", jobDescription: " Role " },
      }).success,
      true,
    );
    assert.equal(
      matchResumeJobSchema.safeParse({
        body: { resumeId: "", jobDescription: "Role" },
      }).success,
      false,
    );
    assert.equal(
      matchResumeJobSchema.safeParse({
        body: { resumeId: "res-1", jobDescription: "Role" },
      }).success,
      true,
    );

    const atLimit = submitAnswerSchema.safeParse({
      body: { questionId: " q-1 ", answer: "a".repeat(10_000) },
    });
    assert.equal(atLimit.success, true);
    if (atLimit.success) {
      assert.equal(atLimit.data.body.questionId, "q-1");
    }
    assert.equal(
      submitAnswerSchema.safeParse({
        body: { questionId: "q-1", answer: "a".repeat(10_001) },
      }).success,
      false,
    );
    assert.equal(
      submitAnswerSchema.safeParse({
        body: { questionId: "q-1", answer: "  " },
      }).success,
      false,
    );
    assert.equal(
      submitAnswerSchema.safeParse({
        body: { questionId: "q-1", answer: "bad\u0007answer" },
      }).success,
      false,
    );
  });

  it("rewriteToneSchema and highlightKeywordsSchema enforce detail bounds", () => {
    assert.equal(
      rewriteToneSchema.safeParse({
        body: {
          currentCoverLetter: "a".repeat(49),
          targetTone: "formal",
        },
      }).success,
      false,
    );
    assert.equal(
      rewriteToneSchema.safeParse({
        body: {
          currentCoverLetter: `Dear team, ${"a".repeat(40)}\u0000`,
          targetTone: "formal",
        },
      }).success,
      false,
    );
    for (const targetTone of [42, null, "", "  ", "unknown"]) {
      assert.equal(
        rewriteToneSchema.safeParse({
          body: {
            currentCoverLetter: `Dear team, ${"a".repeat(40)}`,
            targetTone,
          },
        }).success,
        false,
        `tone=${String(targetTone)}`,
      );
    }

    assert.equal(
      highlightKeywordsSchema.safeParse({
        body: { coverLetter: "a".repeat(50), jobDescription: "A role." },
      }).success,
      true,
    );
    assert.equal(
      highlightKeywordsSchema.safeParse({
        body: { coverLetter: "a".repeat(49), jobDescription: "A role." },
      }).success,
      false,
    );
    assert.equal(
      highlightKeywordsSchema.safeParse({
        body: { coverLetter: "a".repeat(50), jobDescription: "x".repeat(20_001) },
      }).success,
      false,
    );
  });

  it("resignationLetterSchema handles optional tone/reason, invalid characters and bounds", () => {
    const base = { companyName: "Acme", lastDay: "2025-05-01" };
    for (const tone of ["", "   ", undefined]) {
      const parsed = resignationLetterSchema.safeParse({
        body: { ...base, tone },
      });
      assert.equal(parsed.success, true);
      if (parsed.success) {
        assert.equal(parsed.data.body.tone, undefined);
      }
    }
    const parsedReason = resignationLetterSchema.safeParse({
      body: { ...base, reason: "   ", tone: "Friendly Tone" },
    });
    assert.equal(parsedReason.success, true);
    if (parsedReason.success) {
      assert.equal(parsedReason.data.body.reason, undefined);
    }
    for (const bad of [
      { tone: 42 },
      { tone: "a" },
      { tone: "!!!invalid" },
      { reason: "bad\u0002reason" },
      { reason: "x".repeat(501) },
      { lastDay: "May 1; rm -rf" },
      { lastDay: "2025-05-01T00:00:00Z" },
      { companyName: "  " },
    ]) {
      assert.equal(
        resignationLetterSchema.safeParse({ body: { ...base, ...bad } }).success,
        false,
        JSON.stringify(bad).slice(0, 60),
      );
    }
  });

  it("workStyleFit, jobDescriptionOnly, salary and list query schemas close boundary gaps", () => {
    const blankValues = workStyleFitSchema.safeParse({
      body: { companyValuesText: "   " },
    });
    assert.equal(blankValues.success, true);
    if (blankValues.success) {
      assert.equal(blankValues.data.body.companyValuesText, undefined);
    }
    assert.equal(workStyleFitSchema.safeParse({ body: {} }).success, true);
    assert.equal(workStyleFitSchema.safeParse({}).success, false);
    assert.equal(
      workStyleFitSchema.safeParse({
        body: { companyValuesText: "x".repeat(5001) },
      }).success,
      false,
    );

    assert.equal(
      jobDescriptionOnlySchema.safeParse({
        body: { jobDescription: "x".repeat(20_000) },
      }).success,
      true,
    );
    assert.equal(jobDescriptionOnlySchema.safeParse({ body: {} }).success, false);

    assert.equal(
      salaryNegotiationSchema.safeParse({
        body: { currentSalary: 1_000_000_000, offeredSalary: 1_000_000_000 },
      }).success,
      true,
    );
    assert.equal(
      salaryNegotiationSchema.safeParse({
        body: { currentSalary: Number.NaN, offeredSalary: 1 },
      }).success,
      false,
    );
    assert.equal(
      salaryNegotiationSchema.safeParse({
        body: { currentSalary: 0, offeredSalary: Number.POSITIVE_INFINITY },
      }).success,
      false,
    );

    assert.equal(aiListQuerySchema.safeParse({}).success, false);
    for (const query of [
      { page: "-1" },
      { limit: "0" },
      { page: "1.0", limit: "1.0" },
      { page: "0x10" },
      { limit: "1e1" },
      { page: " 7 " },
    ]) {
      const parsed = aiListQuerySchema.safeParse({ query });
      const shouldPass =
        query.page === "1.0" || query.page === " 7 ";
      assert.equal(parsed.success, shouldPass, JSON.stringify(query));
    }
  });
});
