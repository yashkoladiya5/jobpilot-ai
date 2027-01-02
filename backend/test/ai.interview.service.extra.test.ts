import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import prisma from "../src/config/prisma";
import { InterviewService } from "../src/services/ai/interview.service";
import { ApiError } from "../src/utils/ApiError";

interface JobDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

interface SessionDelegate {
  create: (args: unknown) => Promise<{ id: string }>;
  update: (args: unknown) => Promise<unknown>;
  findUnique: (args: unknown) => Promise<unknown>;
  findFirst: (args: unknown) => Promise<unknown>;
}

interface QuestionDelegate {
  createMany: (args: unknown) => Promise<{ count: number }>;
}

interface GeminiModule {
  generateStructuredResponse: (
    prompt: string,
    schema: unknown,
  ) => Promise<{ success: boolean; data?: unknown; rawResponse?: string; error?: string }>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const sessionDelegate = prisma.interviewSession as unknown as SessionDelegate;
const questionDelegate = prisma.interviewQuestion as unknown as QuestionDelegate;
const geminiClient = require("../src/services/ai/gemini.client") as GeminiModule;
const originalJobFindFirst = jobDelegate.findFirst;
const originalSessionCreate = sessionDelegate.create;
const originalSessionUpdate = sessionDelegate.update;
const originalSessionFindUnique = sessionDelegate.findUnique;
const originalSessionFindFirst = sessionDelegate.findFirst;
const originalQuestionCreateMany = questionDelegate.createMany;
const originalGenerate = geminiClient.generateStructuredResponse;
let tempDir: string | null = null;

afterEach(async () => {
  jobDelegate.findFirst = originalJobFindFirst;
  sessionDelegate.create = originalSessionCreate;
  sessionDelegate.update = originalSessionUpdate;
  sessionDelegate.findUnique = originalSessionFindUnique;
  sessionDelegate.findFirst = originalSessionFindFirst;
  questionDelegate.createMany = originalQuestionCreateMany;
  geminiClient.generateStructuredResponse = originalGenerate;
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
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

const questionSet = (count: number, category: string) =>
  Array.from({ length: count }, (_, index) => ({
    question: `${category} question ${index}`,
    category,
    difficulty: "MEDIUM",
    expectedPoints: ["a", "b", "c"],
  }));

const job = (overrides: Record<string, unknown> = {}) => ({
  id: "job-1",
  userId: "user-1",
  companyName: "Acme",
  role: "Senior Backend Engineer",
  notes: "We build distributed systems with TypeScript and Node.js.",
  location: "Remote",
  salaryRange: null,
  resume: null,
  ...overrides,
});

describe("InterviewService.generateQuestions", () => {
  it("persists all generated categories with ordered indices and a raw response", async () => {
    jobDelegate.findFirst = async () => job();
    let createdSessionData: Record<string, unknown> | undefined;
    sessionDelegate.create = async (args) => {
      createdSessionData = (args as { data: Record<string, unknown> }).data;
      return { id: "sess-1" };
    };
    const sessionUpdates: Record<string, unknown>[] = [];
    sessionDelegate.update = async (args) => {
      sessionUpdates.push((args as { data: Record<string, unknown> }).data);
      return {};
    };
    let inserted: Record<string, unknown>[] = [];
    questionDelegate.createMany = async (args) => {
      inserted = (args as { data: Record<string, unknown>[] }).data;
      return { count: inserted.length };
    };
    sessionDelegate.findUnique = async () => ({ id: "sess-1", questions: inserted });
    geminiClient.generateStructuredResponse = async () => ({
      success: true,
      rawResponse: '{"ok":true}',
      data: {
        hrQuestions: questionSet(5, "HR"),
        technicalQuestions: questionSet(5, "TECHNICAL"),
        behavioralQuestions: questionSet(5, "BEHAVIORAL"),
        situationalQuestions: questionSet(5, "SITUATIONAL"),
        followUpQuestions: questionSet(3, "FOLLOW_UP"),
      },
    });

    const service = new InterviewService();
    const result = await service.generateQuestions("user-1", "job-1");

    assert.equal(createdSessionData?.status, "PROCESSING");
    assert.equal(createdSessionData?.jobId, "job-1");
    assert.equal(inserted.length, 23);
    assert.deepEqual(
      inserted.map((row) => row.orderIndex),
      [
        0, 1, 2, 3, 4,
        5, 6, 7, 8, 9,
        10, 11, 12, 13, 14,
        15, 16, 17, 18, 19,
        20, 21, 22,
      ],
    );
    assert.equal(sessionUpdates[0]?.status, "COMPLETED");
    assert.equal(sessionUpdates[0]?.totalQuestions, 23);
    assert.deepEqual(sessionUpdates[0]?.rawResponse, { text: '{"ok":true}' });
    assert.ok(result && (result as { id: string }).id === "sess-1");
  });

  it("marks the session FAILED and throws when generation fails", async () => {
    jobDelegate.findFirst = async () => job();
    sessionDelegate.create = async () => ({ id: "sess-1" });
    let failedData: Record<string, unknown> | undefined;
    sessionDelegate.update = async (args) => {
      failedData = (args as { data: Record<string, unknown> }).data;
      return {};
    };
    geminiClient.generateStructuredResponse = async () => ({
      success: false,
      error: "Gemini blocked the request (SAFETY)",
    });

    const service = new InterviewService();
    await expectApiError(() => service.generateQuestions("user-1", "job-1"), 500);
    assert.equal(failedData?.status, "FAILED");
  });

  it("marks the session FAILED when generation throws unexpectedly", async () => {
    jobDelegate.findFirst = async () => job();
    sessionDelegate.create = async () => ({ id: "sess-1" });
    let failedData: Record<string, unknown> | undefined;
    sessionDelegate.update = async (args) => {
      failedData = (args as { data: Record<string, unknown> }).data;
      return {};
    };
    geminiClient.generateStructuredResponse = async () => {
      throw new Error("socket hang up");
    };

    const service = new InterviewService();
    await expectApiError(() => service.generateQuestions("user-1", "job-1"), 500);
    assert.equal(failedData?.status, "FAILED");
  });

  it("returns 404 for a foreign job without creating a session", async () => {
    jobDelegate.findFirst = async () => null;
    let created = false;
    sessionDelegate.create = async () => {
      created = true;
      return { id: "sess-1" };
    };

    const service = new InterviewService();
    await expectApiError(() => service.generateQuestions("user-1", "job-x"), 404);
    assert.equal(created, false);
  });
});

describe("InterviewService.extractJobKeywords", () => {
  it("rejects short descriptions before extracting", async () => {
    const service = new InterviewService();
    await expectApiError(() => service.extractJobKeywords("user-1", "too short"), 400);
  });

  it("extracts hard and soft skills from a long description", async () => {
    const service = new InterviewService();
    const result = await service.extractJobKeywords(
      "user-1",
      "We need a senior engineer with React, Node.js, Python, PostgreSQL, AWS, Docker and Kubernetes who can lead a team through Agile delivery.",
    );

    assert.ok(result.hardSkills.includes("React"));
    assert.ok(result.hardSkills.includes("Node.js"));
    assert.ok(result.hardSkills.includes("Python"));
    assert.ok(result.hardSkills.includes("SQL"));
    assert.ok(result.hardSkills.includes("AWS/Cloud"));
    assert.ok(result.hardSkills.includes("Containerization"));
    assert.ok(result.softSkills.includes("Leadership"));
    assert.ok(result.softSkills.includes("Teamwork"));
    assert.ok(result.softSkills.includes("Agile Methodologies"));
  });

  it("falls back to generic hard and soft skills when no cues are present", async () => {
    const service = new InterviewService();
    const result = await service.extractJobKeywords(
      "user-1",
      "This role involves a variety of general responsibilities across a friendly workplace with many interesting projects.",
    );
    assert.deepEqual(result.hardSkills, ["System Architecture", "API Design", "Data Structures"]);
    assert.deepEqual(result.softSkills, ["Communication", "Problem Solving", "Adaptability"]);
  });
});

describe("InterviewService mock assessments and elevator pitch", () => {
  it("selects role-specific technical and behavioral assessments", async () => {
    const service = new InterviewService();
    jobDelegate.findFirst = async () => job({ role: "React Frontend Developer" });
    const frontend = await service.generateMockTechnicalAssessment("user-1", "job-1");
    assert.equal(frontend.assessment.title, "Build a Dynamic Dashboard");

    jobDelegate.findFirst = async () => job({ role: "Data Engineer" });
    const data = await service.generateMockTechnicalAssessment("user-1", "job-1");
    assert.equal(data.assessment.title, "Data Cleaning Pipeline");

    jobDelegate.findFirst = async () => job({ role: "Engineering Manager" });
    const behavioral = await service.generateMockBehavioralAssessment("user-1", "job-1");
    assert.ok(behavioral.assessment.focusAreas.includes("Leadership"));

    jobDelegate.findFirst = async () => job({ role: "Staff Architect" });
    const design = await service.generateMockSystemDesignAssessment("user-1", "job-1");
    assert.equal(design.assessment.title, "Advanced System Design");
  });

  it("uses the resume-based elevator pitch when a resume is readable", async () => {
    tempDir = await mkdtemp(join(tmpdir(), "jobpilot-pitch-"));
    const filePath = join(tempDir, "resume.txt");
    await writeFile(
      filePath,
      "Senior engineer with a decade of experience building distributed systems and leading teams.",
      "utf8",
    );
    jobDelegate.findFirst = async () =>
      job({
        resume: {
          id: "res-1",
          userId: "user-1",
          fileName: "resume.txt",
          filePath,
        },
      });

    const service = new InterviewService();
    const result = await service.generateElevatorPitch("user-1", "job-1");
    assert.match(result.pitch, /Based on my background/);
    assert.equal(result.company, "Acme");
    assert.equal(result.tips.length, 3);
  });
});
