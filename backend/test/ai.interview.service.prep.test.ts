import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { InterviewService } from "../src/services/ai/interview.service";
import { ApiError } from "../src/utils/ApiError";

interface SessionDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

interface QuestionDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const sessionDelegate = prisma.interviewSession as unknown as SessionDelegate;
const questionDelegate = prisma.interviewQuestion as unknown as QuestionDelegate;
const originalSessionFindFirst = sessionDelegate.findFirst;
const originalQuestionFindMany = questionDelegate.findMany;

afterEach(() => {
  sessionDelegate.findFirst = originalSessionFindFirst;
  questionDelegate.findMany = originalQuestionFindMany;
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

describe("InterviewService.getPrepTimeBudget", () => {
  const sessionWithQuestions = (
    questions: { orderIndex: number; question: string }[],
  ) => ({ id: "sess-1", userId: "user-1", questions });

  it("rejects budgets below the five-minute floor", async () => {
    sessionDelegate.findFirst = async () =>
      sessionWithQuestions([
        { orderIndex: 1, question: "Tell me about a conflict" },
      ]);

    const service = new InterviewService();
    await expectApiError(
      () => service.getPrepTimeBudget("user-1", "sess-1", 4),
      400,
    );
  });

  it("rejects a session without questions", async () => {
    sessionDelegate.findFirst = async () => sessionWithQuestions([]);

    const service = new InterviewService();
    await expectApiError(
      () => service.getPrepTimeBudget("user-1", "sess-1", 60),
      400,
    );
  });

  it("rejects a budget smaller than the guaranteed minimum", async () => {
    sessionDelegate.findFirst = async () =>
      sessionWithQuestions([
        { orderIndex: 1, question: "One" },
        { orderIndex: 2, question: "Two" },
      ]);

    const service = new InterviewService();
    // Two questions need 3 minutes each; a 5-minute budget cannot cover them.
    await expectApiError(
      () => service.getPrepTimeBudget("user-1", "sess-1", 5),
      400,
    );
  });

  it("allocates the flexible minutes by question weight", async () => {
    sessionDelegate.findFirst = async () =>
      sessionWithQuestions([
        { orderIndex: 1, question: "Tell me about a time you handled conflict" },
        { orderIndex: 2, question: "What is dependency injection?" },
      ]);

    const service = new InterviewService();
    const result = await service.getPrepTimeBudget("user-1", "sess-1", 30);

    assert.equal(result.questionCount, 2);
    assert.equal(result.totalMinutes, 30);

    const [first, second] = result.plan;
    // Every question keeps its guaranteed three minutes...
    assert.ok(first.prepMinutes >= 3);
    assert.ok(second.prepMinutes >= 3);
    // ...the behavioral question carries the extra weight, so it gets more.
    assert.ok(first.prepMinutes > second.prepMinutes);
    // Slots start where the previous one ends.
    assert.equal(first.startsAtMinute, 0);
    assert.equal(second.startsAtMinute, first.prepMinutes);
    // The plan spends the whole budget.
    assert.equal(first.prepMinutes + second.prepMinutes, 30);
    assert.equal(result.heaviestPrep, "Tell me about a time you handled conflict");
    assert.match(result.message, /Spread 30 minutes over 2 question\(s\)/);
  });

  it("allocates the exact budget when equal weights round up independently", async () => {
    const service = new InterviewService();
    for (const totalMinutes of [10, 11, 12, 13]) {
      sessionDelegate.findFirst = async () =>
        sessionWithQuestions([
          { orderIndex: 1, question: "One" },
          { orderIndex: 2, question: "Two" },
          { orderIndex: 3, question: "Three" },
        ]);

      const result = await service.getPrepTimeBudget(
        "user-1",
        "sess-1",
        totalMinutes,
      );

      const allocated = result.plan.reduce((sum, slot) => sum + slot.prepMinutes, 0);
      assert.equal(
        allocated,
        totalMinutes,
        `totalMinutes=${totalMinutes} allocated=${allocated}`,
      );
      assert.ok(result.plan.every((slot) => slot.prepMinutes >= 3));
      assert.equal(result.plan[0].startsAtMinute, 0);
      assert.equal(result.plan[1].startsAtMinute, result.plan[0].prepMinutes);
      assert.equal(
        result.plan[2].startsAtMinute,
        result.plan[0].prepMinutes + result.plan[1].prepMinutes,
      );
    }
  });

  it("rejects fractional and non-finite budgets before loading the session", async () => {
    let queried = false;
    sessionDelegate.findFirst = async () => {
      queried = true;
      return sessionWithQuestions([{ orderIndex: 1, question: "One" }]);
    };

    const service = new InterviewService();
    for (const bad of [30.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expectApiError(
        () => service.getPrepTimeBudget("user-1", "sess-1", bad),
        400,
      );
    }
    assert.equal(queried, false);
  });
});

describe("InterviewService.adviseAnswerLength", () => {
  const questionRow = (
    id: string,
    answer: string | null,
  ) => ({
    id,
    question: `Question ${id}`,
    answer,
    orderIndex: Number(id.split("-")[1]),
  });

  it("requires at least one answered question", async () => {
    sessionDelegate.findFirst = async () => ({
      id: "sess-1",
      userId: "user-1",
    });
    questionDelegate.findMany = async () => [
      questionRow("q-1", null),
      questionRow("q-2", "   "),
    ];

    const service = new InterviewService();
    await expectApiError(
      () => service.adviseAnswerLength("user-1", "sess-1"),
      400,
    );
  });

  it("classifies answers into short, good and long buckets", async () => {
    sessionDelegate.findFirst = async () => ({
      id: "sess-1",
      userId: "user-1",
    });
    const words = (count: number) => Array.from({ length: count }, (_, i) => `w${i}`).join(" ");
    questionDelegate.findMany = async () => [
      questionRow("q-1", words(10)),
      questionRow("q-2", words(100)),
      questionRow("q-3", words(300)),
    ];

    const service = new InterviewService();
    const result = await service.adviseAnswerLength("user-1", "sess-1");

    assert.equal(result.answeredQuestions, 3);
    const verdicts = result.perAnswer.map((entry) => entry.verdict);
    assert.deepEqual(verdicts, ["too-short", "good", "too-long"]);
    assert.equal(result.answersNeedingWork, 2);
    assert.equal(result.averageWords, Math.round((10 + 100 + 300) / 3));
    // 137 words at 150 wpm is about 55 seconds of speech.
    assert.equal(result.averageSpokenSeconds, Math.round((137 / 150) * 60));
    assert.match(result.message, /2 of 3 answers are outside/);
  });

  it("praises answers that sit in the sweet spot", async () => {
    sessionDelegate.findFirst = async () => ({
      id: "sess-1",
      userId: "user-1",
    });
    const words = (count: number) => Array.from({ length: count }, (_, i) => `w${i}`).join(" ");
    questionDelegate.findMany = async () => [
      questionRow("q-1", words(100)),
      questionRow("q-2", words(200)),
    ];

    const service = new InterviewService();
    const result = await service.adviseAnswerLength("user-1", "sess-1");

    assert.equal(result.answersNeedingWork, 0);
    assert.match(result.message, /sweet spot/);
    assert.ok(result.perAnswer.every((entry) => entry.verdict === "good"));
  });
});