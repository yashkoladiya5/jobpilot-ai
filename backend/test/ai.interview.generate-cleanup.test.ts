import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { InterviewService } from "../src/services/ai/interview.service";
import { ApiError } from "../src/utils/ApiError";

interface JobDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}
interface SessionDelegate {
  create: (args: unknown) => Promise<{ id: string }>;
  update: (args: unknown) => Promise<unknown>;
}
interface QuestionDelegate {
  createMany: (args: unknown) => Promise<{ count: number }>;
}
interface GeminiModule {
  generateStructuredResponse: (
    prompt: string,
    schema: unknown,
  ) => Promise<unknown>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const sessionDelegate = prisma.interviewSession as unknown as SessionDelegate;
const questionDelegate = prisma.interviewQuestion as unknown as QuestionDelegate;
const gemini = require("../src/services/ai/gemini.client") as GeminiModule;
const originals = {
  jobFindFirst: jobDelegate.findFirst,
  create: sessionDelegate.create,
  update: sessionDelegate.update,
  createMany: questionDelegate.createMany,
  generate: gemini.generateStructuredResponse,
};

afterEach(() => {
  jobDelegate.findFirst = originals.jobFindFirst;
  sessionDelegate.create = originals.create;
  sessionDelegate.update = originals.update;
  questionDelegate.createMany = originals.createMany;
  gemini.generateStructuredResponse = originals.generate;
});

const job = () => ({
  id: "job-1",
  userId: "user-1",
  companyName: "Acme",
  role: "Engineer",
  notes: "Build things",
  location: "Remote",
  salaryRange: null,
  resume: null,
});

const questionSet = (count: number, category: string) =>
  Array.from({ length: count }, (_, i) => ({
    question: `${category} question ${i}`,
    category,
  }));

describe("InterviewService generation throw cleanup", () => {
  it("records FAILED and throws a clean 500 on a thrown client error", async () => {
    jobDelegate.findFirst = async () => job();
    sessionDelegate.create = async () => ({ id: "sess-1" });
    const updates: Record<string, unknown>[] = [];
    sessionDelegate.update = async (args) => {
      updates.push((args as { data: Record<string, unknown> }).data);
      return {};
    };
    let inserted = false;
    questionDelegate.createMany = async () => {
      inserted = true;
      return { count: 0 };
    };
    gemini.generateStructuredResponse = async () => {
      throw new TypeError("fetch failed");
    };

    await assert.rejects(
      () => new InterviewService().generateQuestions("user-1", "job-1"),
      (error: unknown) =>
        error instanceof ApiError &&
        error.statusCode === 500 &&
        /interrupted/i.test(error.message),
    );
    assert.deepEqual(updates, [{ status: "FAILED" }]);
    assert.equal(inserted, false);
  });

  it("still throws the original 500 when the FAILED update also fails", async () => {
    jobDelegate.findFirst = async () => job();
    sessionDelegate.create = async () => ({ id: "sess-1" });
    let updateCalls = 0;
    sessionDelegate.update = async () => {
      updateCalls++;
      throw new Error("db down");
    };
    gemini.generateStructuredResponse = async () => {
      throw new Error("boom");
    };

    await assert.rejects(
      () => new InterviewService().generateQuestions("user-1", "job-1"),
      (error: unknown) => error instanceof ApiError && error.statusCode === 500,
    );
    assert.equal(updateCalls, 1);
  });
});

describe("InterviewService persistence failure cleanup", () => {
  it("marks FAILED when createMany fails after the COMPLETED update", async () => {
    jobDelegate.findFirst = async () => job();
    sessionDelegate.create = async () => ({ id: "sess-1" });
    const updates: Record<string, unknown>[] = [];
    sessionDelegate.update = async (args) => {
      updates.push((args as { data: Record<string, unknown> }).data);
      return {};
    };
    questionDelegate.createMany = async () => {
      throw new Error("db write failed");
    };
    gemini.generateStructuredResponse = async () => ({
      success: true,
      rawResponse: "{}",
      data: {
        hrQuestions: questionSet(5, "HR"),
        technicalQuestions: questionSet(5, "TECHNICAL"),
        behavioralQuestions: questionSet(5, "BEHAVIORAL"),
        situationalQuestions: questionSet(5, "SITUATIONAL"),
        followUpQuestions: questionSet(3, "FOLLOW_UP"),
      },
    });

    await assert.rejects(
      () => new InterviewService().generateQuestions("user-1", "job-1"),
      (error: unknown) =>
        error instanceof ApiError &&
        error.statusCode === 500 &&
        /save generated/i.test(error.message),
    );
    assert.deepEqual(
      updates.map((data) => data.status),
      ["COMPLETED", "FAILED"],
    );
  });
});
