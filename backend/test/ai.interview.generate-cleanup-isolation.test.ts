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
interface GeminiModule {
  generateStructuredResponse: (
    prompt: string,
    schema: unknown,
  ) => Promise<unknown>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const sessionDelegate = prisma.interviewSession as unknown as SessionDelegate;
const gemini = require("../src/services/ai/gemini.client") as GeminiModule;
const originalJob = jobDelegate.findFirst;
const originalCreate = sessionDelegate.create;
const originalUpdate = sessionDelegate.update;
const originalGenerate = gemini.generateStructuredResponse;

afterEach(() => {
  jobDelegate.findFirst = originalJob;
  sessionDelegate.create = originalCreate;
  sessionDelegate.update = originalUpdate;
  gemini.generateStructuredResponse = originalGenerate;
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

describe("InterviewService generation cleanup idempotence", () => {
  it("only issues one FAILED update when generation rejects", async () => {
    jobDelegate.findFirst = async () => job();
    sessionDelegate.create = async () => ({ id: "sess-1" });
    let updateCalls = 0;
    sessionDelegate.update = async () => {
      updateCalls++;
      return {};
    };
    gemini.generateStructuredResponse = async () => {
      throw new Error("network down");
    };

    await assert.rejects(
      () => new InterviewService().generateQuestions("user-1", "job-1"),
      (error: unknown) => error instanceof ApiError && error.statusCode === 500,
    );
    assert.equal(updateCalls, 1);
  });

  it("does not touch unrelated sessions when marking FAILED", async () => {
    jobDelegate.findFirst = async () => job();
    sessionDelegate.create = async () => ({ id: "sess-target" });
    const updateArgs: unknown[] = [];
    sessionDelegate.update = async (args) => {
      updateArgs.push(args);
      return {};
    };
    gemini.generateStructuredResponse = async () => {
      throw new Error("network down");
    };

    await assert.rejects(
      () => new InterviewService().generateQuestions("user-1", "job-1"),
      (error: unknown) => error instanceof ApiError,
    );
    assert.equal(updateArgs.length, 1);
    assert.deepEqual(
      (updateArgs[0] as { where: { id: string } }).where,
      { id: "sess-target" },
    );
  });

  it("surfaces a 500 error instance for non-ApiError persistence failures", async () => {
    jobDelegate.findFirst = async () => job();
    sessionDelegate.create = async () => ({ id: "sess-1" });
    sessionDelegate.update = async () => {
      throw new RangeError("bad serialization");
    };
    const questionDelegate = prisma.interviewQuestion as unknown as {
      createMany: (args: unknown) => Promise<{ count: number }>;
    };
    const originalCreateMany = questionDelegate.createMany;
    let createManyCalled = false;
    questionDelegate.createMany = async () => {
      createManyCalled = true;
      return { count: 0 };
    };
    try {
      gemini.generateStructuredResponse = async () => ({
        success: true,
        rawResponse: "{}",
        data: {
          hrQuestions: [],
          technicalQuestions: [],
          behavioralQuestions: [],
          situationalQuestions: [],
          followUpQuestions: [],
        },
      });
      await assert.rejects(
        () => new InterviewService().generateQuestions("user-1", "job-1"),
        (error: unknown) =>
          error instanceof ApiError && error.statusCode === 500,
      );
      assert.equal(createManyCalled, false);
    } finally {
      questionDelegate.createMany = originalCreateMany;
    }
  });
});
