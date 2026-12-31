import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { InterviewService } from "../src/services/ai/interview.service";
import { ApiError } from "../src/utils/ApiError";

interface SessionDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  count: (args: unknown) => Promise<number>;
}

interface QuestionDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
  count: (args: unknown) => Promise<number>;
}

interface ResultDelegate {
  aggregate: (args: unknown) => Promise<{
    _avg: { overallScore: number | null };
    _max: { overallScore: number | null };
  }>;
}

const sessionDelegate = prisma.interviewSession as unknown as SessionDelegate;
const questionDelegate = prisma.interviewQuestion as unknown as QuestionDelegate;
const resultDelegate = prisma.interviewResult as unknown as ResultDelegate;
const originalSessionFindFirst = sessionDelegate.findFirst;
const originalSessionCount = sessionDelegate.count;
const originalQuestionFindMany = questionDelegate.findMany;
const originalQuestionCount = questionDelegate.count;
const originalResultAggregate = resultDelegate.aggregate;

afterEach(() => {
  sessionDelegate.findFirst = originalSessionFindFirst;
  sessionDelegate.count = originalSessionCount;
  questionDelegate.findMany = originalQuestionFindMany;
  questionDelegate.count = originalQuestionCount;
  resultDelegate.aggregate = originalResultAggregate;
});

describe("InterviewService.getDifficultyCurve", () => {
  const ownedSession = { id: "sess-1", userId: "user-1" };

  it("rejects a session without questions", async () => {
    sessionDelegate.findFirst = async () => ownedSession;
    questionDelegate.findMany = async () => [];

    const service = new InterviewService();
    await assert.rejects(
      () => service.getDifficultyCurve("user-1", "sess-1"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 400);
        return true;
      },
    );
  });

  it("rates cue words and question length into difficulty levels", async () => {
    sessionDelegate.findFirst = async () => ownedSession;
    // 40 tokens is over the 25-word length cue; the text is also long enough
    // to check the 70-character clipping.
    const longQuestion = "x ".repeat(40);
    questionDelegate.findMany = async () => [
      { orderIndex: 1, question: "What is a monad?" },
      { orderIndex: 2, question: "Explain your last project" },
      { orderIndex: 3, question: "Design a scalable cache layer" },
      { orderIndex: 4, question: longQuestion },
    ];

    const service = new InterviewService();
    const result = await service.getDifficultyCurve("user-1", "sess-1");

    const levels = result.curve.map((entry) => entry.level);
    // easy cue, plain medium, hard cue, and an over-long question.
    assert.deepEqual(levels, [1, 2, 3, 3]);
    const difficulties = result.curve.map((entry) => entry.difficulty);
    assert.deepEqual(difficulties, ["easy", "medium", "hard", "hard"]);
    // The curve text is clipped for the list display.
    assert.equal(result.curve[3].question.length, 70);
  });

  it("recognises a progressive ramp shape", async () => {
    sessionDelegate.findFirst = async () => ownedSession;
    questionDelegate.findMany = async () => [
      { orderIndex: 1, question: "What is dependency injection?" },
      { orderIndex: 2, question: "Walk me through your workflow" },
      { orderIndex: 3, question: "Design a rate limiter" },
      { orderIndex: 4, question: "Architect a trade-off analysis" },
    ];

    const service = new InterviewService();
    const result = await service.getDifficultyCurve("user-1", "sess-1");

    // Easy openers, hard closers: the second half ramps above the first.
    assert.equal(result.shape, "progressive-ramp");
    assert.ok(result.secondHalfAvgDifficulty >= result.firstHalfAvgDifficulty);
    assert.match(result.message, /ramp/i);
  });

  it("flags a front-loaded curve", async () => {
    sessionDelegate.findFirst = async () => ownedSession;
    questionDelegate.findMany = async () => [
      { orderIndex: 1, question: "Design a distributed cache" },
      { orderIndex: 2, question: "Architect a trade-off analysis" },
      { orderIndex: 3, question: "What is a monad?" },
      { orderIndex: 4, question: "Define polymorphism" },
    ];

    const service = new InterviewService();
    const result = await service.getDifficultyCurve("user-1", "sess-1");

    assert.equal(result.shape, "front-loaded");
    assert.match(result.message, /hardest questions come early/i);
  });

  it("does not report a single-question curve as front-loaded", async () => {
    sessionDelegate.findFirst = async () => ownedSession;
    questionDelegate.findMany = async () => [
      { orderIndex: 1, question: "Design a distributed cache" },
    ];

    const service = new InterviewService();
    const result = await service.getDifficultyCurve("user-1", "sess-1");

    assert.equal(result.curve.length, 1);
    assert.equal(result.shape, "progressive-ramp");
    assert.equal(result.firstHalfAvgDifficulty, result.secondHalfAvgDifficulty);
  });
});

describe("InterviewService.getInterviewPerformanceSummary", () => {
  it("derives completion and readiness from the aggregates", async () => {
    let sessionCountCalls = 0;
    sessionDelegate.count = async () => {
      sessionCountCalls++;
      // First call: all sessions; second: completed-ish sessions.
      return sessionCountCalls === 1 ? 10 : 6;
    };
    let questionCountCalls = 0;
    questionDelegate.count = async () => {
      questionCountCalls++;
      return questionCountCalls === 1 ? 20 : 12;
    };
    resultDelegate.aggregate = async () => ({
      _avg: { overallScore: 72.6 },
      _max: { overallScore: 95 },
    });

    const service = new InterviewService();
    const result = await service.getInterviewPerformanceSummary("user-1");

    assert.equal(result.totalSessions, 10);
    assert.equal(result.completedSessions, 6);
    assert.equal(result.inProgressSessions, 4);
    assert.equal(result.totalQuestions, 20);
    assert.equal(result.answeredQuestions, 12);
    assert.equal(result.completionRate, 60);
    assert.equal(result.averageScore, 73);
    assert.equal(result.bestScore, 95);
    // 73 >= 60 but < 80: Moderate.
    assert.equal(result.readinessLevel, "Moderate");
    assert.match(result.summaryMessage, /Completed 6 of 10 sessions/);
  });

  it("greets a brand-new account with the zero-session message", async () => {
    sessionDelegate.count = async () => 0;
    questionDelegate.count = async () => 0;
    resultDelegate.aggregate = async () => ({
      _avg: { overallScore: null },
      _max: { overallScore: null },
    });

    const service = new InterviewService();
    const result = await service.getInterviewPerformanceSummary("user-1");

    assert.equal(result.totalSessions, 0);
    assert.equal(result.completionRate, 0);
    assert.equal(result.averageScore, 0);
    assert.equal(result.bestScore, 0);
    assert.equal(result.readinessLevel, "Needs Preparation");
    assert.match(result.summaryMessage, /No interview sessions recorded yet/);
  });
});