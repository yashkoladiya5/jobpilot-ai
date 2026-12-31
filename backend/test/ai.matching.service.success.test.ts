import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import prisma from "../src/config/prisma";
import { MatchingService } from "../src/services/ai/matching.service";
import { ApiError } from "../src/utils/ApiError";

interface JobDelegate {
  create: (args: unknown) => Promise<{ id: string }>;
  update: (args: unknown) => Promise<unknown>;
  findMany: (args: unknown) => Promise<unknown[]>;
}

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

interface GeminiModule {
  generateStructuredResponse: (
    prompt: string,
    schema: { parse: (data: unknown) => unknown },
  ) => Promise<{
    success: boolean;
    data?: unknown;
    rawResponse?: string;
    error?: string;
  }>;
}

const jobDelegate = prisma.jobAnalysis as unknown as JobDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const geminiClient = require("../src/services/ai/gemini.client") as GeminiModule;
const originalCreate = jobDelegate.create;
const originalUpdate = jobDelegate.update;
const originalFindMany = jobDelegate.findMany;
const originalResumeFindFirst = resumeDelegate.findFirst;
const originalGenerate = geminiClient.generateStructuredResponse;
let tempDir: string | null = null;

afterEach(async () => {
  jobDelegate.create = originalCreate;
  jobDelegate.update = originalUpdate;
  jobDelegate.findMany = originalFindMany;
  resumeDelegate.findFirst = originalResumeFindFirst;
  geminiClient.generateStructuredResponse = originalGenerate;
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
});

const writeResume = async (content: string) => {
  tempDir = await mkdtemp(join(tmpdir(), "jobpilot-match-success-"));
  const filePath = join(tempDir, "resume.txt");
  await writeFile(filePath, content, "utf8");
  resumeDelegate.findFirst = async () => ({
    id: "res-1",
    userId: "user-1",
    fileName: "resume.txt",
    filePath,
  });
};

const matchOutput = {
  matchScore: 86,
  matchedSkills: ["TypeScript", "Node.js"],
  missingSkills: ["Kubernetes"],
  priorityImprovements: ["Add deployment metrics"],
  interviewRiskAreas: ["System design"],
  overallAssessment: "Strong backend fit with minor gaps.",
};

describe("MatchingService.matchResumeAndJob success path", () => {
  it("persists the completed analysis and returns the parsed match", async () => {
    await writeResume("TypeScript engineer with Node.js experience.");
    let createdData: Record<string, unknown> | undefined;
    let updatedArgs: { where: unknown; data: Record<string, unknown> } | undefined;
    let promptSeen = "";
    jobDelegate.create = async (args) => {
      createdData = (args as { data: Record<string, unknown> }).data;
      return { id: "ja-1" };
    };
    jobDelegate.update = async (args) => {
      updatedArgs = args as typeof updatedArgs;
      return {};
    };
    geminiClient.generateStructuredResponse = async (prompt) => {
      promptSeen = prompt;
      return {
        success: true,
        data: matchOutput,
        rawResponse: '{"matchScore":86}',
      };
    };

    const service = new MatchingService();
    const result = await service.matchResumeAndJob(
      "user-1",
      "res-1",
      "  We need a TypeScript engineer.  ",
    );

    assert.equal(createdData?.jobDescription, "We need a TypeScript engineer.");
    assert.equal(createdData?.status, "PROCESSING");
    assert.ok(promptSeen.includes("<resume>"));
    assert.ok(promptSeen.includes("<job_description>"));
    assert.deepEqual(result, { matchResult: matchOutput, analysisId: "ja-1" });
    assert.deepEqual(updatedArgs?.where, { id: "ja-1" });
    assert.equal(updatedArgs?.data.status, "COMPLETED");
    assert.equal(updatedArgs?.data.resumeMatchScore, 86);
    assert.deepEqual(updatedArgs?.data.missingSkills, ["Kubernetes"]);
    assert.deepEqual(updatedArgs?.data.recommendedChanges, ["Add deployment metrics"]);
    assert.deepEqual(updatedArgs?.data.rawResponse, { text: '{"matchScore":86}' });
    assert.ok(updatedArgs?.data.analyzedAt instanceof Date);
  });

  it("omits rawResponse when the model returns no raw text", async () => {
    await writeResume("Resume text.");
    let updatedData: Record<string, unknown> | undefined;
    jobDelegate.create = async () => ({ id: "ja-2" });
    jobDelegate.update = async (args) => {
      updatedData = (args as { data: Record<string, unknown> }).data;
      return {};
    };
    geminiClient.generateStructuredResponse = async () => ({
      success: true,
      data: matchOutput,
    });

    const result = await new MatchingService().matchResumeAndJob(
      "user-1",
      "res-1",
      "A role.",
    );

    assert.equal(result.analysisId, "ja-2");
    assert.equal(updatedData?.rawResponse, undefined);
  });
});

describe("MatchingService pagination and work-style error edges", () => {
  it("clamps negative, zero, fractional and oversized recent-match limits", async () => {
    const takes: number[] = [];
    jobDelegate.findMany = async (args) => {
      takes.push((args as { take: number }).take);
      return [];
    };
    const service = new MatchingService();

    await service.getRecentMatches("user-1", -2);
    await service.getRecentMatches("user-1", 0);
    await service.getRecentMatches("user-1", Number.NaN);
    await service.getRecentMatches("user-1", 7.9);
    await service.getRecentMatches("user-1", Number.POSITIVE_INFINITY);

    assert.deepEqual(takes, [1, 5, 5, 7, 50]);
  });

  it("rejects an unreadable resume instead of scoring empty text", async () => {
    resumeDelegate.findFirst = async () => ({
      id: "res-1",
      userId: "user-1",
      fileName: "missing.txt",
      filePath: "/definitely/missing/resume.txt",
    });

    await assert.rejects(
      () =>
        new MatchingService().predictWorkStyleFit(
          "user-1",
          "res-1",
          "Remote-first team.",
        ),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 400);
        assert.match(error.message, /Resume file could not be read/);
        return true;
      },
    );
  });
});
