import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import { careerInsightsSchema } from "../src/services/ai/schemas/career-insights.schema";
import { jobAnalysisSchema } from "../src/services/ai/schemas/job-analysis.schema";
import { resumeAnalysisSchema } from "../src/services/ai/schemas/resume-analysis.schema";
import { resumeMatchingSchema } from "../src/services/ai/schemas/resume-matching.schema";
import {
  interviewQuestionsSchema,
  QUESTION_CATEGORIES,
  QUESTION_DIFFICULTIES,
} from "../src/services/ai/schemas/interview.schema";
import {
  dedupedStrings,
  idSchema,
  optionalLabelSchema,
  scoreSchema,
} from "../src/services/ai/schemas/shared";

describe("AI schema cross-field edge cases", () => {
  it("resumeMatchingSchema accepts score boundaries and trims or dedupes lists", () => {
    const base = {
      matchScore: 0,
      matchedSkills: [" TypeScript ", "typescript", "Node.js"],
      missingSkills: ["Docker"],
      priorityImprovements: ["Add metrics"],
      interviewRiskAreas: ["System design"],
      overallAssessment: `  ${"A".repeat(10)}  `,
    };
    const parsed = resumeMatchingSchema.parse(base);
    assert.equal(parsed.matchScore, 0);
    assert.deepEqual(parsed.matchedSkills, ["TypeScript", "Node.js"]);
    assert.equal(parsed.overallAssessment.length, 10);

    for (const matchScore of [-0.1, 100.1, Number.NaN]) {
      assert.equal(
        resumeMatchingSchema.safeParse({ ...base, matchScore }).success,
        false,
        `matchScore=${String(matchScore)}`,
      );
    }
    assert.equal(resumeMatchingSchema.safeParse({ ...base, matchScore: 100 }).success, true);
    assert.equal(
      resumeMatchingSchema.safeParse({
        ...base,
        overallAssessment: "  too short  ",
      }).success,
      false,
    );
  });

  it("jobAnalysisSchema allows a null score but rejects invalid scores and trims experience", () => {
    const base = {
      requiredSkills: ["Go", "go", "Rust"],
      preferredSkills: ["Kubernetes"],
      experienceRequired: "  3+ years  ",
      missingSkills: [],
      resumeMatchScore: null,
      recommendedChanges: ["Show scale"],
    };
    const parsed = jobAnalysisSchema.parse(base);
    assert.deepEqual(parsed.requiredSkills, ["Go", "Rust"]);
    assert.equal(parsed.experienceRequired, "3+ years");

    for (const resumeMatchScore of [-1, 101, Number.NaN]) {
      assert.equal(
        jobAnalysisSchema.safeParse({ ...base, resumeMatchScore }).success,
        false,
      );
    }
    assert.equal(
      jobAnalysisSchema.safeParse({ ...base, experienceRequired: "  1  " }).success,
      false,
    );
  });

  it("resumeAnalysisSchema trims summaries before enforcing minimums and dedupes keywords", () => {
    const base = {
      atsScore: 100,
      strengths: ["Clear impact"],
      weaknesses: ["Few metrics"],
      missingKeywords: ["Rust", "rust", "Go"],
      suggestions: ["Add numbers"],
      experienceSummary: "  1234567890  ",
      skillsSummary: "  12345  ",
      recruiterFeedback: "  1234567890  ",
    };
    const parsed = resumeAnalysisSchema.parse(base);
    assert.equal(parsed.experienceSummary, "1234567890");
    assert.equal(parsed.skillsSummary, "12345");
    assert.equal(parsed.recruiterFeedback, "1234567890");
    assert.deepEqual(parsed.missingKeywords, ["Rust", "Go"]);

    assert.equal(
      resumeAnalysisSchema.safeParse({ ...base, experienceSummary: "   123456789   " }).success,
      false,
    );
    assert.equal(
      resumeAnalysisSchema.safeParse({ ...base, skillsSummary: "   1234   " }).success,
      false,
    );
    assert.equal(
      resumeAnalysisSchema.safeParse({ ...base, atsScore: Number.NaN }).success,
      false,
    );
    const tooMany = Array.from({ length: 31 }, (_, i) => `kw${i}`);
    assert.equal(
      resumeAnalysisSchema.safeParse({ ...base, missingKeywords: tooMany }).success,
      false,
    );
  });

  it("careerInsightsSchema dedupes trimmed gaps and rejects oversized lists", () => {
    const base = {
      careerScore: 50,
      interviewReadiness: 50,
      resumeStrength: 50,
      jobMatchQuality: 50,
      applicationSuccessRate: 50,
      skillGaps: [" Kubernetes ", "kubernetes", "Docker"],
      recommendations: ["  Practice STAR  ", "practice star", "Apply more"],
    };
    const parsed = careerInsightsSchema.parse(base);
    assert.deepEqual(parsed.skillGaps, ["Kubernetes", "Docker"]);
    assert.deepEqual(parsed.recommendations, ["Practice STAR", "Apply more"]);
    assert.equal(
      careerInsightsSchema.safeParse({
        ...base,
        careerScore: Number.POSITIVE_INFINITY,
      }).success,
      false,
    );
    assert.equal(
      careerInsightsSchema.safeParse({
        ...base,
        skillGaps: Array.from({ length: 11 }, (_, i) => `gap${i}`),
      }).success,
      false,
    );
    assert.equal(
      careerInsightsSchema.safeParse({
        ...base,
        recommendations: ["a"],
      }).success,
      false,
    );
  });

  it("interviewQuestionsSchema normalizes enums, trims questions and rejects non-string enums", () => {
    const question = (overrides: Record<string, unknown> = {}) => ({
      question: "  Explain how you design APIs  ",
      category: " technical ",
      difficulty: " hard ",
      expectedPoints: ["  Trade-offs  ", "trade-offs", "Scalability"],
      ...overrides,
    });
    const payload = {
      hrQuestions: Array.from({ length: 5 }, () => question()),
      technicalQuestions: Array.from({ length: 5 }, () => question()),
      behavioralQuestions: Array.from({ length: 5 }, () => question()),
      situationalQuestions: Array.from({ length: 5 }, () => question()),
      followUpQuestions: Array.from({ length: 3 }, () => question()),
    };

    const parsed = interviewQuestionsSchema.parse(payload);
    assert.equal(parsed.hrQuestions[0].category, "TECHNICAL");
    assert.equal(parsed.hrQuestions[0].difficulty, "HARD");
    assert.equal(parsed.hrQuestions[0].question, "Explain how you design APIs");
    assert.deepEqual(parsed.hrQuestions[0].expectedPoints, [
      "Trade-offs",
      "Scalability",
    ]);
    assert.deepEqual([...QUESTION_CATEGORIES], [
      "HR",
      "TECHNICAL",
      "BEHAVIORAL",
      "SITUATIONAL",
      "FOLLOW_UP",
    ]);
    assert.deepEqual([...QUESTION_DIFFICULTIES], ["EASY", "MEDIUM", "HARD"]);

    for (const bad of [
      { category: 123 },
      { difficulty: null },
      { question: "  short  " },
      { question: `  ${"x".repeat(301)}  ` },
      { expectedPoints: ["ok", "ok", "ok", "ok", "ok", "ok", "ok", "ok", "nine"] },
    ]) {
      const badPayload = {
        ...payload,
        hrQuestions: [question(bad), ...Array.from({ length: 4 }, () => question())],
      };
      assert.equal(
        interviewQuestionsSchema.safeParse(badPayload).success,
        false,
        JSON.stringify(bad).slice(0, 60),
      );
    }
  });

  it("shared primitives reject non-string items and normalize optional labels", () => {
    assert.equal(scoreSchema.safeParse(100).success, true);
    assert.equal(scoreSchema.safeParse(Number.POSITIVE_INFINITY).success, false);
    assert.equal(idSchema.safeParse("  session_1  ").success, true);
    assert.equal(idSchema.safeParse(123).success, false);
    assert.equal(optionalLabelSchema.parse("   "), undefined);
    assert.equal(optionalLabelSchema.safeParse(42).success, false);
    assert.equal(optionalLabelSchema.parse("  label  "), "label");
    assert.equal(dedupedStrings(1, 10, 2).safeParse("not-an-array").success, false);
    assert.equal(dedupedStrings(1, 10, 2).safeParse(["ok", 5]).success, false);
    assert.deepEqual(
      dedupedStrings(1, 10, 2).parse(["", "ok", "  ", "OK"]),
      ["ok"],
    );
  });
});
