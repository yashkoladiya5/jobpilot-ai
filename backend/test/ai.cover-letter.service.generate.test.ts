import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { CoverLetterService } from "../src/services/ai/cover-letter.service";
import { ApiError } from "../src/utils/ApiError";

interface CoverLetterDelegate {
  create: (args: unknown) => Promise<{ id: string }>;
  update: (args: unknown) => Promise<unknown>;
}

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

interface JobDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

interface GeminiModule {
  generateStructuredResponse: (
    prompt: string,
    schema: unknown,
    retries?: number,
  ) => Promise<unknown>;
}

const coverLetterDelegate = prisma.coverLetter as unknown as CoverLetterDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const geminiClient = require("../src/services/ai/gemini.client") as GeminiModule;

const originalCreate = coverLetterDelegate.create;
const originalUpdate = coverLetterDelegate.update;
const originalResumeFindFirst = resumeDelegate.findFirst;
const originalJobFindFirst = jobDelegate.findFirst;
const originalGenerate = geminiClient.generateStructuredResponse;

afterEach(() => {
  coverLetterDelegate.create = originalCreate;
  coverLetterDelegate.update = originalUpdate;
  resumeDelegate.findFirst = originalResumeFindFirst;
  jobDelegate.findFirst = originalJobFindFirst;
  geminiClient.generateStructuredResponse = originalGenerate;
});

const ownedResume = {
  id: "resume-1",
  userId: "user-1",
  fileName: "resume.pdf",
  filePath: "/nonexistent/resume.pdf",
  mimeType: "application/pdf",
};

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

describe("CoverLetterService.generateCoverLetter", () => {
  it("rejects blank or non-string job descriptions before touching storage", async () => {
    let resumeLookedUp = false;
    resumeDelegate.findFirst = async () => {
      resumeLookedUp = true;
      return ownedResume;
    };

    const service = new CoverLetterService();
    await expectApiError(
      () => service.generateCoverLetter("user-1", "resume-1", "   "),
      400,
    );
    await expectApiError(
      () => service.generateCoverLetter(
        "user-1",
        "resume-1",
        42 as unknown as string,
      ),
      400,
    );
    assert.equal(resumeLookedUp, false);
  });

  it("stores a PROCESSING row and marks it COMPLETED on a successful model reply", async () => {
    resumeDelegate.findFirst = async () => ownedResume;
    const jobLookups: unknown[] = [];
    jobDelegate.findFirst = async (args) => {
      jobLookups.push(args);
      return { id: "job-1" };
    };

    let createArgs: { data: Record<string, unknown> } | undefined;
    coverLetterDelegate.create = async (args) => {
      createArgs = args as typeof createArgs;
      return { id: "cl-1" };
    };
    let updateArgs:
      | { where: { id: string }; data: Record<string, unknown> }
      | undefined;
    coverLetterDelegate.update = async (args) => {
      updateArgs = args as typeof updateArgs;
      return { id: "cl-1", status: "COMPLETED" };
    };
    let promptSeen = "";
    geminiClient.generateStructuredResponse = async (prompt) => {
      promptSeen = prompt;
      return {
        success: true,
        data: {
          coverLetter: "a".repeat(120),
          keyHighlights: ["React", "SQL"],
          tone: "confident",
          wordCount: 120,
        },
        rawResponse: '{"coverLetter":"aaaa"}',
      };
    };

    const service = new CoverLetterService();
    const result = await service.generateCoverLetter(
      "user-1",
      "resume-1",
      "  Build reliable APIs  ",
      " job-1 ",
      "  CONFIDENT ",
    );

    assert.equal(result.id, "cl-1");
    assert.deepEqual(createArgs?.data, {
      userId: "user-1",
      resumeId: "resume-1",
      jobId: "job-1",
      jobDescription: "Build reliable APIs",
      tone: "confident",
      coverLetterText: "",
      status: "PROCESSING",
    });
    assert.deepEqual(jobLookups, [
      { where: { id: "job-1", userId: "user-1" }, select: { id: true } },
    ]);
    assert.ok(promptSeen.includes("TONE: confident"));
    assert.deepEqual(updateArgs?.where, { id: "cl-1" });
    assert.equal(updateArgs?.data.status, "COMPLETED");
    assert.equal(updateArgs?.data.coverLetterText, "a".repeat(120));
    assert.equal(updateArgs?.data.tone, "confident");
    assert.deepEqual(updateArgs?.data.rawResponse, { text: '{"coverLetter":"aaaa"}' });
    assert.ok(updateArgs?.data.generatedAt instanceof Date);
  });

  it("ignores a job id that does not belong to the user and records failures", async () => {
    resumeDelegate.findFirst = async () => ownedResume;
    let jobLookups = 0;
    jobDelegate.findFirst = async () => {
      jobLookups += 1;
      return null;
    };

    let createArgs: { data: Record<string, unknown> } | undefined;
    coverLetterDelegate.create = async (args) => {
      createArgs = args as typeof createArgs;
      return { id: "cl-2" };
    };
    let updateArgs:
      | { where: { id: string }; data: Record<string, unknown> }
      | undefined;
    coverLetterDelegate.update = async (args) => {
      updateArgs = args as typeof updateArgs;
      return { id: "cl-2", status: "FAILED" };
    };

    const service = new CoverLetterService();
    // No Gemini key is configured in the test environment, so the generation
    // call returns a structured failure without making a network request.
    await service.generateCoverLetter(
      "user-1",
      "resume-1",
      "We are hiring a backend engineer.",
      "job-foreign",
    );

    assert.equal(jobLookups, 1);
    assert.equal(createArgs?.data.jobId, null);
    assert.equal(createArgs?.data.tone, "professional");
    assert.deepEqual(updateArgs?.where, { id: "cl-2" });
    assert.equal(updateArgs?.data.status, "FAILED");
    assert.match(String(updateArgs?.data.errorMessage), /GEMINI_API_KEY/);
    assert.equal(updateArgs?.data.rawResponse, undefined);
  });

  it("rejects unsupported or non-string tones without creating a row", async () => {
    resumeDelegate.findFirst = async () => ownedResume;
    jobDelegate.findFirst = async () => null;
    let created = false;
    coverLetterDelegate.create = async () => {
      created = true;
      return { id: "cl-3" };
    };

    const service = new CoverLetterService();
    await expectApiError(
      () => service.generateCoverLetter("user-1", "resume-1", "Hiring a designer.", undefined, "pirate"),
      400,
    );
    await expectApiError(
      () => service.generateCoverLetter(
        "user-1",
        "resume-1",
        "Hiring a designer.",
        undefined,
        123 as unknown as string,
      ),
      400,
    );
    assert.equal(created, false);
  });

  it("marks the row FAILED and rethrows when the generator throws", async () => {
    resumeDelegate.findFirst = async () => ownedResume;
    jobDelegate.findFirst = async () => null;
    coverLetterDelegate.create = async () => ({ id: "cl-throw" });

    let updateArgs:
      | { where: { id: string }; data: Record<string, unknown> }
      | undefined;
    coverLetterDelegate.update = async (args) => {
      updateArgs = args as typeof updateArgs;
      return { id: "cl-throw", status: "FAILED" };
    };
    geminiClient.generateStructuredResponse = async () => {
      throw new Error("socket hang up");
    };

    const service = new CoverLetterService();
    await assert.rejects(
      () => service.generateCoverLetter("user-1", "resume-1", "Hiring an engineer."),
      /socket hang up/,
    );

    assert.deepEqual(updateArgs?.where, { id: "cl-throw" });
    assert.equal(updateArgs?.data.status, "FAILED");
    assert.equal(updateArgs?.data.errorMessage, "socket hang up");
  });

  it("returns 404 for a resume owned by another user", async () => {
    resumeDelegate.findFirst = async () => null;
    let created = false;
    coverLetterDelegate.create = async () => {
      created = true;
      return { id: "cl-4" };
    };

    const service = new CoverLetterService();
    await expectApiError(
      () => service.generateCoverLetter("user-1", "resume-foreign", "Hiring a designer."),
      404,
    );
    assert.equal(created, false);
  });
});
