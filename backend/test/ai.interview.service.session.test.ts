import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { InterviewService } from "../src/services/ai/interview.service";
import { ApiError } from "../src/utils/ApiError";

interface SessionDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  findMany: (args: unknown) => Promise<unknown[]>;
  update: (args: unknown) => Promise<unknown>;
}

interface QuestionDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
  count: (args: unknown) => Promise<number>;
}

interface ResultDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const sessionDelegate = prisma.interviewSession as unknown as SessionDelegate;
const questionDelegate = prisma.interviewQuestion as unknown as QuestionDelegate;
const resultDelegate = prisma.interviewResult as unknown as ResultDelegate;
interface GeminiModule {
  generateStructuredResponse: (
    prompt: string,
    schema: unknown,
  ) => Promise<{ success: boolean; data?: unknown; error?: string }>;
}
const geminiClient = require("../src/services/ai/gemini.client") as GeminiModule;
const originalGenerate = geminiClient.generateStructuredResponse;
const originalSessionFindFirst = sessionDelegate.findFirst;
const originalSessionFindMany = sessionDelegate.findMany;
const originalSessionUpdate = sessionDelegate.update;
const originalQuestionFindUnique = questionDelegate.findUnique;
const originalQuestionUpdate = questionDelegate.update;
const originalQuestionCount = questionDelegate.count;
const originalResultFindFirst = resultDelegate.findFirst;

afterEach(() => {
  sessionDelegate.findFirst = originalSessionFindFirst;
  sessionDelegate.findMany = originalSessionFindMany;
  sessionDelegate.update = originalSessionUpdate;
  questionDelegate.findUnique = originalQuestionFindUnique;
  questionDelegate.update = originalQuestionUpdate;
  questionDelegate.count = originalQuestionCount;
  resultDelegate.findFirst = originalResultFindFirst;
  geminiClient.generateStructuredResponse = originalGenerate;
});

const expectApiError = async (
  run: () => Promise<unknown>,
  statusCode: number,
): Promise<void> => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, statusCode);
    return true;
  });
};

describe("InterviewService.getSessions", () => {
  it("lists the recent sessions newest-first with a bounded scan", async () => {
    let args: Record<string, unknown> | undefined;
    sessionDelegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [];
    };

    const service = new InterviewService();
    await service.getSessions("user-1");

    assert.deepEqual(args?.where, { userId: "user-1" });
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(args?.take, 100);
  });
});

describe("InterviewService.getSession", () => {
  it("loads the session with questions ordered by orderIndex", async () => {
    let args: { where: Record<string, unknown>; include?: unknown } | undefined;
    sessionDelegate.findFirst = async (a) => {
      args = a as typeof args;
      return {
        id: "sess-1",
        userId: "user-1",
        questions: [{ orderIndex: 1 }, { orderIndex: 2 }],
      };
    };

    const service = new InterviewService();
    const session = await service.getSession("sess-1", "user-1");

    assert.equal(session.id, "sess-1");
    const record = args as { where: Record<string, unknown>; include: { questions: { orderBy: { orderIndex: string } } } };
    assert.deepEqual(record.where, { id: "sess-1", userId: "user-1" });
    assert.deepEqual(record.include.questions.orderBy, { orderIndex: "asc" });
  });

  it("returns 404 for a session owned by someone else", async () => {
    sessionDelegate.findFirst = async () => null;

    const service = new InterviewService();
    await expectApiError(() => service.getSession("sess-foreign", "user-1"), 404);
  });
});

describe("InterviewService.submitAnswer", () => {
  const questionRow = (overrides: Record<string, unknown> = {}) => ({
    id: "q-1",
    question: "Tell me about a conflict",
    orderIndex: 2,
    sessionId: "sess-1",
    session: { id: "sess-1", userId: "user-1", totalQuestions: 5 },
    ...overrides,
  });

  it("rejects an empty or oversized answer before querying", async () => {
    let queried = false;
    questionDelegate.findUnique = async () => {
      queried = true;
      return questionRow();
    };

    const service = new InterviewService();
    await expectApiError(
      () => service.submitAnswer("q-1", "   ", "user-1"),
      400,
    );
    await expectApiError(
      () => service.submitAnswer("q-1", "a".repeat(10001), "user-1"),
      400,
    );
    assert.equal(queried, false);
  });

  it("returns 404 for an unknown or foreign question", async () => {
    questionDelegate.findUnique = async () => null;
    const service = new InterviewService();
    await expectApiError(() => service.submitAnswer("q-x", "answer", "user-1"), 404);

    questionDelegate.findUnique = async () =>
      questionRow({ session: { id: "sess-1", userId: "other-user", totalQuestions: 5 } });
    await expectApiError(() => service.submitAnswer("q-1", "answer", "user-1"), 404);
  });

  it("scores short, medium and long answers in tiered buckets", async () => {
    const tiers: [string, number][] = [
      ["x".repeat(20), 4],
      ["x".repeat(21), 6],
      ["x".repeat(51), 8],
    ];

    for (const [answer, expectedScore] of tiers) {
      let updatedScore: number | undefined;
      questionDelegate.findUnique = async () => questionRow();
      questionDelegate.update = async (a) => {
        updatedScore = (a as { data: { score: number } }).data.score;
        return {};
      };
      questionDelegate.count = async () => 1;
      sessionDelegate.update = async () => ({});

      const service = new InterviewService();
      await service.submitAnswer("q-1", answer, "user-1");
      assert.equal(updatedScore, expectedScore, `answer length ${answer.length}`);
    }
  });

  it("records the answer and advances the session progress", async () => {
    const questionUpdates: Record<string, unknown>[] = [];
    let sessionUpdate: { where: { id: string }; data: Record<string, unknown> } | undefined;

    questionDelegate.findUnique = async () => questionRow();
    questionDelegate.update = async (a) => {
      questionUpdates.push((a as { data: Record<string, unknown> }).data);
      return {};
    };
    questionDelegate.count = async () => 3;
    sessionDelegate.update = async (a) => {
      sessionUpdate = a as typeof sessionUpdate;
      return {};
    };

    const service = new InterviewService();
    const result = await service.submitAnswer("q-1", "  A solid answer.  ", "user-1");

    // The answer is trimmed before it is stored.
    assert.equal(questionUpdates[0]?.answer, "A solid answer.");
    // Progress reflects the counted answers and the next question index.
    assert.deepEqual(sessionUpdate?.where, { id: "sess-1" });
    assert.equal(sessionUpdate?.data.answeredQuestions, 3);
    assert.equal(sessionUpdate?.data.currentQuestionIndex, 3);
    assert.equal(result.answeredCount, 3);
    assert.equal(result.totalQuestions, 5);
  });

  it("falls back to the default feedback when the model is unavailable", async () => {
    questionDelegate.findUnique = async () => questionRow();
    questionDelegate.update = async () => ({});
    questionDelegate.count = async () => 1;
    sessionDelegate.update = async () => ({});

    const service = new InterviewService();
    const result = await service.submitAnswer("q-1", "A good answer here", "user-1");

    // No GEMINI_API_KEY in tests: the structured-feedback call fails and the
    // deterministic default must be used instead.
    assert.equal(
      result.feedback,
      "Good answer. Consider providing more specific examples from your experience.",
    );
  });

  it("returns the model's score and feedback when AI evaluation succeeds", async () => {
    questionDelegate.findUnique = async () => questionRow();
    const updates: Record<string, unknown>[] = [];
    questionDelegate.update = async (a) => {
      updates.push((a as { data: Record<string, unknown> }).data);
      return {};
    };
    questionDelegate.count = async () => 1;
    sessionDelegate.update = async () => ({});
    geminiClient.generateStructuredResponse = async () => ({
      success: true,
      data: {
        feedback: "Excellent, concrete example.",
        score: 9,
        improvementTip: "Add measurable impact.",
      },
    });

    const service = new InterviewService();
    const result = await service.submitAnswer("q-1", "A short answer", "user-1");

    // The heuristic first stored 4 for the short answer, then the model's
    // score replaced it; the response must reflect the persisted score.
    assert.equal(updates[0]?.score, 4);
    assert.equal(updates[1]?.score, 9);
    assert.equal(updates[1]?.feedback, "Excellent, concrete example.");
    assert.equal(result.score, 9);
    assert.equal(result.feedback, "Excellent, concrete example.");
  });
});

describe("InterviewService.getResult", () => {
  it("returns the stored result for the session", async () => {
    sessionDelegate.findFirst = async () => ({ id: "sess-1", userId: "user-1" });
    resultDelegate.findFirst = async () => ({ id: "res-1", sessionId: "sess-1" });

    const service = new InterviewService();
    const result = await service.getResult("sess-1", "user-1");
    assert.equal(result.id, "res-1");
  });

  it("returns 404 when the session has no result yet", async () => {
    sessionDelegate.findFirst = async () => ({ id: "sess-1", userId: "user-1" });
    resultDelegate.findFirst = async () => null;

    const service = new InterviewService();
    await expectApiError(() => service.getResult("sess-1", "user-1"), 404);
  });
});