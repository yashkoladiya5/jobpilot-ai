import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { InterviewService } from "../src/services/ai/interview.service";

interface SessionDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

interface ResultDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const sessionDelegate = prisma.interviewSession as unknown as SessionDelegate;
const resultDelegate = prisma.interviewResult as unknown as ResultDelegate;
const originalSessionFindMany = sessionDelegate.findMany;
const originalResultFindMany = resultDelegate.findMany;

afterEach(() => {
  sessionDelegate.findMany = originalSessionFindMany;
  resultDelegate.findMany = originalResultFindMany;
});

describe("InterviewService.getInterviewTips", () => {
  it("falls back to general tips without completed sessions", async () => {
    sessionDelegate.findMany = async () => [];

    const service = new InterviewService();
    const result = await service.getInterviewTips("user-1");

    assert.equal(result.generalTips.length, 3);
    assert.match(result.personalizedAdvice, /Complete a mock interview/);
    assert.equal("averageRecentScore" in result, false);
  });

  it("advises structure for low recent averages", async () => {
    // A null score counts as zero: (30 + 0) / 2 = 15.
    sessionDelegate.findMany = async () => [{ score: 30 }, { score: null }];

    const service = new InterviewService();
    const result = await service.getInterviewTips("user-1");

    assert.match(result.personalizedAdvice, /structuring your answers/i);
    assert.equal(result.averageRecentScore, 15);
  });

  it("advises impact emphasis for mid-range averages", async () => {
    sessionDelegate.findMany = async () => [{ score: 60 }];

    const service = new InterviewService();
    const result = await service.getInterviewTips("user-1");

    assert.match(result.personalizedAdvice, /impact of your actions/i);
    assert.equal(result.averageRecentScore, 60);
  });

  it("praises high averages and keeps the general tips", async () => {
    sessionDelegate.findMany = async () => [{ score: 90 }, { score: 80 }];

    const service = new InterviewService();
    const result = await service.getInterviewTips("user-1");

    assert.match(result.personalizedAdvice, /doing great/i);
    assert.equal(result.averageRecentScore, 85);
    assert.equal(result.generalTips.length, 3);
  });
});

describe("InterviewService.getInterviewCategoryStats", () => {
  it("returns zeros for a user without results", async () => {
    resultDelegate.findMany = async () => [];

    const service = new InterviewService();
    const result = await service.getInterviewCategoryStats("user-1");

    assert.equal(result.hr, 0);
    assert.equal(result.technical, 0);
    assert.match(result.message, /No completed interviews/);
  });

  it("averages each category across the recent results", async () => {
    resultDelegate.findMany = async () => [
      { categoryScores: { technical: 80, behavioral: 60 } },
      { categoryScores: { technical: 60, hr: 40 } },
      { categoryScores: null },
    ];

    const service = new InterviewService();
    const result = await service.getInterviewCategoryStats("user-1");

    assert.equal(result.technical, 70);
    assert.equal(result.behavioral, 60);
    assert.equal(result.hr, 40);
    // Categories never scored stay at zero.
    assert.equal(result.situational, 0);
    assert.equal(result.follow_up, 0);
  });
});

describe("InterviewService.getInterviewReadinessScore", () => {
  it("starts from zero without interview results", async () => {
    resultDelegate.findMany = async () => [];

    const service = new InterviewService();
    const result = await service.getInterviewReadinessScore("user-1");

    assert.equal(result.readinessScore, 0);
    assert.equal(result.level, "Needs Practice");
    assert.match(result.message, /first mock interview/i);
  });

  it("classifies the average of the three most recent results", async () => {
    const cases: [number[], string, number][] = [
      [[90, 80], "Highly Ready", 85],
      [[75, 65], "Ready", 70],
      [[55, 45], "Almost There", 50],
      [[40, 30], "Needs Practice", 35],
    ];

    for (const [scores, expectedLevel, expectedScore] of cases) {
      resultDelegate.findMany = async () =>
        scores.map((overallScore) => ({ overallScore }));

      const service = new InterviewService();
      const result = await service.getInterviewReadinessScore("user-1");

      assert.equal(result.readinessScore, expectedScore, `scores=${scores}`);
      assert.equal(result.level, expectedLevel, `scores=${scores}`);
    }
  });

  it("reverses the recent trend into chronological order", async () => {
    // The query is newest-first; the trend must read oldest to newest.
    resultDelegate.findMany = async () => [
      { overallScore: 90 },
      { overallScore: 70 },
      { overallScore: 50 },
    ];

    const service = new InterviewService();
    const result = await service.getInterviewReadinessScore("user-1");

    assert.deepEqual(result.recentTrend, [50, 70, 90]);
    assert.equal(result.readinessScore, 70);
  });
});