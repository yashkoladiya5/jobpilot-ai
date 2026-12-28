import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { InterviewService } from "../src/services/ai/interview.service";
import { ApiError } from "../src/utils/ApiError";

interface SessionDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
  delete: (args: unknown) => Promise<unknown>;
}

interface QuestionDelegate {
  updateMany: (args: unknown) => Promise<{ count: number }>;
}

interface ResultDelegate {
  create: (args: unknown) => Promise<unknown>;
  deleteMany: (args: unknown) => Promise<{ count: number }>;
}

const sessionDelegate = prisma.interviewSession as unknown as SessionDelegate;
const questionDelegate = prisma.interviewQuestion as unknown as QuestionDelegate;
const resultDelegate = prisma.interviewResult as unknown as ResultDelegate;
const originalSessionFindFirst = sessionDelegate.findFirst;
const originalSessionUpdate = sessionDelegate.update;
const originalSessionDelete = sessionDelegate.delete;
const originalQuestionUpdateMany = questionDelegate.updateMany;
const originalResultCreate = resultDelegate.create;
const originalResultDeleteMany = resultDelegate.deleteMany;

afterEach(() => {
  sessionDelegate.findFirst = originalSessionFindFirst;
  sessionDelegate.update = originalSessionUpdate;
  sessionDelegate.delete = originalSessionDelete;
  questionDelegate.updateMany = originalQuestionUpdateMany;
  resultDelegate.create = originalResultCreate;
  resultDelegate.deleteMany = originalResultDeleteMany;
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

const answeredQuestion = (
  orderIndex: number,
  question: string,
  score: number | null,
) => ({
  id: `q-${orderIndex}`,
  orderIndex,
  question,
  answer: score === null ? null : "An answer",
  answeredAt: score === null ? null : new Date(),
  score,
  category: "technical",
});

describe("InterviewService.completeSession", () => {
  it("rejects a repeat completion", async () => {
    sessionDelegate.findFirst = async () => ({
      id: "sess-1",
      userId: "user-1",
      status: "COMPLETED",
      totalQuestions: 2,
      questions: [],
    });

    const service = new InterviewService();
    await expectApiError(() => service.completeSession("sess-1", "user-1"), 400);
  });

  it("scores answered questions and stores the result", async () => {
    sessionDelegate.findFirst = async () => ({
      id: "sess-1",
      userId: "user-1",
      status: "IN_PROGRESS",
      totalQuestions: 3,
      questions: [
        answeredQuestion(1, "What is a monad?", 8),
        answeredQuestion(2, "Design a cache", 4),
        answeredQuestion(3, "Never answered", null),
      ],
    });

    let created: { data: Record<string, unknown> } | undefined;
    resultDelegate.create = async (a) => {
      created = a as typeof created;
      return { id: "res-1" };
    };
    let sessionUpdate: { where: { id: string }; data: Record<string, unknown> } | undefined;
    sessionDelegate.update = async (a) => {
      sessionUpdate = a as typeof sessionUpdate;
      return {};
    };

    const service = new InterviewService();
    const result = await service.completeSession("sess-1", "user-1");

    // (8 + 4) / 2 answered = 6 average, scaled to 60 on the 0-100 scale.
    assert.equal(created?.data.overallScore, 60);
    assert.equal(created?.data.sessionId, "sess-1");
    const strengths = created?.data.strengths as string[];
    const improvements = created?.data.improvements as string[];
    assert.deepEqual(strengths, ["What is a monad?"]);
    assert.deepEqual(improvements, ["Design a cache"]);
    assert.equal(result.id, "res-1");

    assert.deepEqual(sessionUpdate?.where, { id: "sess-1" });
    assert.equal(sessionUpdate?.data.status, "COMPLETED");
    assert.equal(sessionUpdate?.data.score, 60);
    assert.ok(sessionUpdate?.data.completedAt instanceof Date);
  });

  it("returns a zero result when nothing was answered", async () => {
    sessionDelegate.findFirst = async () => ({
      id: "sess-1",
      userId: "user-1",
      status: "IN_PROGRESS",
      totalQuestions: 2,
      questions: [answeredQuestion(1, "q1", null), answeredQuestion(2, "q2", null)],
    });
    let created: { data: Record<string, unknown> } | undefined;
    resultDelegate.create = async (a) => {
      created = a as typeof created;
      return { id: "res-zero" };
    };
    sessionDelegate.update = async () => ({});

    const service = new InterviewService();
    await service.completeSession("sess-1", "user-1");

    assert.equal(created?.data.overallScore, 0);
    assert.deepEqual(created?.data.strengths, []);
    assert.deepEqual(created?.data.improvements, []);
  });
});

describe("InterviewService.resetSession", () => {
  it("clears answers, resets progress and removes old results", async () => {
    sessionDelegate.findFirst = async () => ({
      id: "sess-1",
      userId: "user-1",
      status: "COMPLETED",
    });

    let cleared: { where: Record<string, unknown>; data: Record<string, unknown> } | undefined;
    questionDelegate.updateMany = async (a) => {
      cleared = a as typeof cleared;
      return { count: 3 };
    };
    let sessionUpdate: { data: Record<string, unknown> } | undefined;
    sessionDelegate.update = async (a) => {
      sessionUpdate = a as typeof sessionUpdate;
      return { id: "sess-1" };
    };
    let resultsDeleted: Record<string, unknown> | undefined;
    resultDelegate.deleteMany = async (a) => {
      resultsDeleted = (a as { where: Record<string, unknown> }).where;
      return { count: 1 };
    };

    const service = new InterviewService();
    const updated = await service.resetSession("sess-1", "user-1");

    // Every question of the session loses its answer and feedback.
    assert.deepEqual(cleared?.where, { sessionId: "sess-1" });
    assert.equal(cleared?.data.answer, null);
    assert.equal(cleared?.data.feedback, null);
    assert.equal(cleared?.data.score, null);
    assert.equal(cleared?.data.answeredAt, null);

    // The session becomes retryable: PENDING with zeroed progress.
    assert.equal(sessionUpdate?.data.status, "PENDING");
    assert.equal(sessionUpdate?.data.answeredQuestions, 0);
    assert.equal(sessionUpdate?.data.currentQuestionIndex, 0);
    assert.equal(sessionUpdate?.data.score, null);
    assert.equal(sessionUpdate?.data.completedAt, null);
    assert.equal(updated.id, "sess-1");

    // Stale results from the previous attempt are removed.
    assert.deepEqual(resultsDeleted, { sessionId: "sess-1" });
  });
});

describe("InterviewService.deleteSession and archiveInterviewSession", () => {
  it("deletes an owned session and reports the id", async () => {
    sessionDelegate.findFirst = async () => ({ id: "sess-1", userId: "user-1" });
    let deletedId: string | undefined;
    sessionDelegate.delete = async (a) => {
      deletedId = (a as { where: { id: string } }).where.id;
      return { id: "sess-1" };
    };

    const service = new InterviewService();
    const result = await service.deleteSession("sess-1", "user-1");

    assert.equal(deletedId, "sess-1");
    assert.deepEqual(result, { deletedId: "sess-1" });
  });

  it("does not delete a foreign session", async () => {
    sessionDelegate.findFirst = async () => null;
    let deleted = false;
    sessionDelegate.delete = async () => {
      deleted = true;
      return {};
    };

    const service = new InterviewService();
    await expectApiError(() => service.deleteSession("sess-foreign", "user-1"), 404);
    assert.equal(deleted, false);
  });

  it("flags an archived session with a jobDescription prefix", async () => {
    sessionDelegate.findFirst = async () => ({
      id: "sess-1",
      userId: "user-1",
      jobDescription: "Senior engineer role",
    });
    let updatedDescription: string | undefined;
    sessionDelegate.update = async (a) => {
      updatedDescription = (a as { data: { jobDescription: string } }).data.jobDescription;
      return {};
    };

    const service = new InterviewService();
    await service.archiveInterviewSession("sess-1", "user-1");

    assert.equal(updatedDescription, "[ARCHIVED] Senior engineer role");
  });

  it("rejects archiving an already archived session", async () => {
    sessionDelegate.findFirst = async () => ({
      id: "sess-1",
      userId: "user-1",
      jobDescription: "[ARCHIVED] Senior engineer role",
    });

    const service = new InterviewService();
    await expectApiError(
      () => service.archiveInterviewSession("sess-1", "user-1"),
      400,
    );
  });
});