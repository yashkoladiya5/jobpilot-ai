import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { InterviewService } from "../src/services/ai/interview.service";

interface JobDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}
interface SessionDelegate {
  create: (args: unknown) => Promise<{ id: string }>;
  update: (args: unknown) => Promise<unknown>;
  findUnique: (args: unknown) => Promise<unknown>;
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
  job: jobDelegate.findFirst,
  create: sessionDelegate.create,
  update: sessionDelegate.update,
  findUnique: sessionDelegate.findUnique,
  createMany: questionDelegate.createMany,
  generate: gemini.generateStructuredResponse,
};

afterEach(() => {
  jobDelegate.findFirst = originals.job;
  sessionDelegate.create = originals.create;
  sessionDelegate.update = originals.update;
  sessionDelegate.findUnique = originals.findUnique;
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

const questions = (count: number, category: string) =>
  Array.from({ length: count }, (_, i) => ({
    question: `${category} question ${i}`,
    category,
  }));

describe("InterviewService generation success path", () => {
  it("does not mark the session FAILED after a successful save", async () => {
    jobDelegate.findFirst = async () => job();
    sessionDelegate.create = async () => ({ id: "sess-1" });
    const statuses: unknown[] = [];
    sessionDelegate.update = async (args) => {
      statuses.push((args as { data: { status?: unknown } }).data.status);
      return {};
    };
    let inserted = 0;
    questionDelegate.createMany = async (args) => {
      inserted = (args as { data: unknown[] }).data.length;
      return { count: inserted };
    };
    sessionDelegate.findUnique = async () => ({ id: "sess-1" });
    gemini.generateStructuredResponse = async () => ({
      success: true,
      rawResponse: "{}",
      data: {
        hrQuestions: questions(5, "HR"),
        technicalQuestions: questions(5, "TECHNICAL"),
        behavioralQuestions: questions(5, "BEHAVIORAL"),
        situationalQuestions: questions(5, "SITUATIONAL"),
        followUpQuestions: questions(3, "FOLLOW_UP"),
      },
    });

    const result = await new InterviewService().generateQuestions("user-1", "job-1");
    assert.deepEqual(statuses, ["COMPLETED"]);
    assert.equal(inserted, 23);
    assert.ok(result);
  });

  it("propagates unexpected find failures after persistence as clean 500", async () => {
    jobDelegate.findFirst = async () => job();
    sessionDelegate.create = async () => ({ id: "sess-1" });
    const statuses: unknown[] = [];
    sessionDelegate.update = async (args) => {
      statuses.push((args as { data: { status?: unknown } }).data.status);
      return {};
    };
    questionDelegate.createMany = async () => ({ count: 0 });
    sessionDelegate.findUnique = async () => {
      throw new Error("read replica lag");
    };
    gemini.generateStructuredResponse = async () => ({
      success: true,
      rawResponse: "{}",
      data: {
        hrQuestions: questions(5, "HR"),
        technicalQuestions: questions(5, "TECHNICAL"),
        behavioralQuestions: questions(5, "BEHAVIORAL"),
        situationalQuestions: questions(5, "SITUATIONAL"),
        followUpQuestions: questions(3, "FOLLOW_UP"),
      },
    });

    await assert.rejects(
      () => new InterviewService().generateQuestions("user-1", "job-1"),
      /read replica lag/,
    );
    // The COMPLETED write already succeeded; it is not rolled back here.
    assert.deepEqual(statuses, ["COMPLETED"]);
  });
});
