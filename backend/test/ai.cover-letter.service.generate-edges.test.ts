import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { CoverLetterService } from "../src/services/ai/cover-letter.service";

interface CoverLetterDelegate {
  create: (args: unknown) => Promise<{ id: string }>;
  update: (args: unknown) => Promise<unknown>;
}

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

interface GeminiModule {
  generateStructuredResponse: (prompt: string, schema: unknown) => Promise<unknown>;
}

const coverLetterDelegate = prisma.coverLetter as unknown as CoverLetterDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const geminiClient = require("../src/services/ai/gemini.client") as GeminiModule;

const originalCreate = coverLetterDelegate.create;
const originalUpdate = coverLetterDelegate.update;
const originalResumeFindFirst = resumeDelegate.findFirst;
const originalGenerate = geminiClient.generateStructuredResponse;

afterEach(() => {
  coverLetterDelegate.create = originalCreate;
  coverLetterDelegate.update = originalUpdate;
  resumeDelegate.findFirst = originalResumeFindFirst;
  geminiClient.generateStructuredResponse = originalGenerate;
});

const ownedResume = {
  id: "resume-1",
  userId: "user-1",
  fileName: "resume.pdf",
  filePath: "/nonexistent/resume.pdf",
  mimeType: "application/pdf",
};

describe("CoverLetterService generation failure edges", () => {
  it("stores a fallback error message when the generator rejects with a non-Error", async () => {
    resumeDelegate.findFirst = async () => ownedResume;
    coverLetterDelegate.create = async () => ({ id: "cl-1" });
    let updateArgs:
      | { where: { id: string }; data: Record<string, unknown> }
      | undefined;
    coverLetterDelegate.update = async (args) => {
      updateArgs = args as typeof updateArgs;
      return { id: "cl-1" };
    };
    geminiClient.generateStructuredResponse = async () => {
      throw "raw string failure";
    };

    const service = new CoverLetterService();
    let rejected: unknown;
    try {
      await service.generateCoverLetter("user-1", "resume-1", "Hiring an engineer.");
    } catch (error) {
      rejected = error;
    }

    assert.equal(rejected, "raw string failure");
    assert.equal(updateArgs?.data.status, "FAILED");
    assert.equal(updateArgs?.data.errorMessage, "Cover letter generation failed");
  });

  it("preserves the original generator error when the failure update also throws", async () => {
    resumeDelegate.findFirst = async () => ownedResume;
    coverLetterDelegate.create = async () => ({ id: "cl-2" });
    coverLetterDelegate.update = async () => {
      throw new Error("persistence offline");
    };
    geminiClient.generateStructuredResponse = async () => {
      throw new Error("upstream timeout");
    };

    const service = new CoverLetterService();
    await assert.rejects(
      () => service.generateCoverLetter("user-1", "resume-1", "Hiring an engineer."),
      /upstream timeout/,
    );
  });
});
