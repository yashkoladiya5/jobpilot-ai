import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import prisma from "../src/config/prisma";
import { ResumeAnalysisService } from "../src/services/ai/resume-analysis.service";
import { ApiError } from "../src/utils/ApiError";

interface AnalysisDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  create: (args: unknown) => Promise<{ id: string }>;
  update: (args: unknown) => Promise<unknown>;
}

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

interface GeminiModule {
  generateStructuredResponse: (
    prompt: string,
    schema: unknown,
  ) => Promise<{
    success: boolean;
    data?: unknown;
    rawResponse?: string;
    error?: string;
  }>;
}

const delegate = prisma.resumeAnalysis as unknown as AnalysisDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const geminiClient = require("../src/services/ai/gemini.client") as GeminiModule;
const originalFindFirst = delegate.findFirst;
const originalCreate = delegate.create;
const originalUpdate = delegate.update;
const originalResumeFindFirst = resumeDelegate.findFirst;
const originalGenerate = geminiClient.generateStructuredResponse;
let tempDir: string | null = null;

afterEach(async () => {
  delegate.findFirst = originalFindFirst;
  delegate.create = originalCreate;
  delegate.update = originalUpdate;
  resumeDelegate.findFirst = originalResumeFindFirst;
  geminiClient.generateStructuredResponse = originalGenerate;
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
});

const mockOwnedAnalysis = (analysis: Record<string, unknown>) => {
  resumeDelegate.findFirst = async () => ({
    id: "res-1",
    userId: "user-1",
    fileName: "cv.txt",
    filePath: "/tmp/unused-resume.txt",
  });
  delegate.findFirst = async () => ({
    id: "ra-1",
    resumeId: "res-1",
    ...analysis,
  });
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

describe("ResumeAnalysisService keyword optimization edge cases", () => {
  it("ignores blank missing-keyword entries when generating recommendations", async () => {
    mockOwnedAnalysis({
      atsScore: 65,
      missingKeywords: ["  ", "Docker", "", "  AWS  "],
    });

    const service = new ResumeAnalysisService();
    const result = await service.getResumeKeywordOptimization("user-1", "res-1");

    assert.deepEqual(
      result.recommendations.map((entry) => entry.keyword),
      ["Docker", "AWS"],
    );
    assert.match(result.message, /boost your ATS score to 80/);
  });

  it("treats all-blank missing keywords as already optimized", async () => {
    mockOwnedAnalysis({ atsScore: 90, missingKeywords: [" ", "\t"] });

    const service = new ResumeAnalysisService();
    const result = await service.getResumeKeywordOptimization("user-1", "res-1");

    assert.equal(result.score, 95);
    assert.deepEqual(result.recommendations, []);
    assert.match(result.message, /highly optimized/);
  });
});

describe("ResumeAnalysisService.analyzeResume", () => {
  const setupResumeFile = async (content: string) => {
    tempDir = await mkdtemp(join(tmpdir(), "jobpilot-resume-analysis-"));
    const filePath = join(tempDir, "resume.txt");
    await writeFile(filePath, content, "utf8");
    resumeDelegate.findFirst = async () => ({
      id: "res-1",
      userId: "user-1",
      fileName: "resume.txt",
      mimeType: "text/plain",
      filePath,
    });
  };

  it("stores a failed analysis with the model error when generation fails", async () => {
    await setupResumeFile("Resume text");
    let created = false;
    let updated: Record<string, unknown> | undefined;
    delegate.create = async () => {
      created = true;
      return { id: "ra-new" };
    };
    delegate.update = async (args) => {
      updated = (args as { data: Record<string, unknown> }).data;
      return {};
    };

    const service = new ResumeAnalysisService();
    await service.analyzeResume("user-1", "res-1");

    assert.equal(created, true);
    assert.equal(updated?.status, "FAILED");
    assert.match(String(updated?.errorMessage), /GEMINI_API_KEY/);
  });

  it("stores the model output and timestamp on success", async () => {
    await setupResumeFile("Resume text");
    delegate.create = async () => ({ id: "ra-new" });
    geminiClient.generateStructuredResponse = async () => ({
      success: true,
      rawResponse: "{}",
      data: {
        atsScore: 88,
        strengths: ["Clear layout"],
        weaknesses: ["Few metrics"],
        missingKeywords: ["Docker"],
        suggestions: ["Quantify impact"],
        experienceSummary: "Six years building web apps.",
        skillsSummary: "TypeScript and Node.",
        recruiterFeedback: "Strong candidate overall.",
      },
    });
    let updated: Record<string, unknown> | undefined;
    delegate.update = async (args) => {
      updated = (args as { data: Record<string, unknown> }).data;
      return {};
    };

    const service = new ResumeAnalysisService();
    await service.analyzeResume("user-1", "res-1");

    assert.equal(updated?.status, "COMPLETED");
    assert.equal(updated?.atsScore, 88);
    assert.deepEqual(updated?.missingKeywords, ["Docker"]);
    assert.deepEqual(updated?.rawResponse, { text: "{}" });
    assert.ok(updated?.analyzedAt instanceof Date);
  });

  it("returns 404 before touching storage for a foreign resume", async () => {
    resumeDelegate.findFirst = async () => null;
    let created = false;
    delegate.create = async () => {
      created = true;
      return { id: "ra-new" };
    };

    const service = new ResumeAnalysisService();
    await expectApiError(() => service.analyzeResume("user-1", "res-foreign"), 404);
    assert.equal(created, false);
  });
});
