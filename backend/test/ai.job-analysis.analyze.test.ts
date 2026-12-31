import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobAnalysisService } from "../src/services/ai/job-analysis.service";
import { ApiError } from "../src/utils/ApiError";

interface JobAnalysisDelegate {
  create: (args: unknown) => Promise<{ id: string }>;
  update: (args: unknown) => Promise<unknown>;
}

interface JobDelegate {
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

const analysisDelegate = prisma.jobAnalysis as unknown as JobAnalysisDelegate;
const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const geminiClient = require("../src/services/ai/gemini.client") as GeminiModule;
const originalCreate = analysisDelegate.create;
const originalUpdate = analysisDelegate.update;
const originalJobFindFirst = jobDelegate.findFirst;
const originalGenerate = geminiClient.generateStructuredResponse;

afterEach(() => {
  analysisDelegate.create = originalCreate;
  analysisDelegate.update = originalUpdate;
  jobDelegate.findFirst = originalJobFindFirst;
  geminiClient.generateStructuredResponse = originalGenerate;
});

const expectApiError = async (run: () => Promise<unknown>, statusCode: number) => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, statusCode);
    return true;
  });
};

const validAnalysis = {
  requiredSkills: ["TypeScript"],
  preferredSkills: ["GraphQL"],
  experienceRequired: "3+ years",
  missingSkills: ["Docker"],
  resumeMatchScore: 82,
  recommendedChanges: ["Add metrics"],
};

describe("JobAnalysisService.analyzeJobDescription", () => {
  it("rejects blank and oversized descriptions before touching storage", async () => {
    let created = false;
    analysisDelegate.create = async () => {
      created = true;
      return { id: "ja-1" };
    };
    const service = new JobAnalysisService();

    await expectApiError(() => service.analyzeJobDescription("user-1", "   "), 400);
    await expectApiError(
      () => service.analyzeJobDescription("user-1", "x".repeat(60_001)),
      400,
    );
    assert.equal(created, false);
  });

  it("creates, runs and completes an analysis without a job id", async () => {
    let createdData: Record<string, unknown> | undefined;
    let updatedArgs: { where: unknown; data: Record<string, unknown> } | undefined;
    let promptReceived = "";
    analysisDelegate.create = async (args) => {
      createdData = (args as { data: Record<string, unknown> }).data;
      return { id: "ja-1" };
    };
    analysisDelegate.update = async (args) => {
      updatedArgs = args as typeof updatedArgs;
      return { id: "ja-1", status: "COMPLETED" };
    };
    geminiClient.generateStructuredResponse = async (prompt) => {
      promptReceived = prompt;
      return { success: true, data: validAnalysis, rawResponse: '{"requiredSkills":[]}' };
    };

    const service = new JobAnalysisService();
    const result = await service.analyzeJobDescription(
      "user-1",
      "  We need a TypeScript engineer.  ",
    );

    assert.deepEqual(createdData, {
      jobId: null,
      userId: "user-1",
      jobDescription: "We need a TypeScript engineer.",
      status: "PROCESSING",
    });
    assert.equal(promptReceived.includes("We need a TypeScript engineer."), true);
    assert.equal(promptReceived.includes("Set resumeMatchScore to null"), true);
    assert.deepEqual(updatedArgs?.where, { id: "ja-1" });
    assert.equal(updatedArgs?.data.status, "COMPLETED");
    assert.deepEqual(updatedArgs?.data.requiredSkills, ["TypeScript"]);
    assert.equal(updatedArgs?.data.resumeMatchScore, 82);
    assert.deepEqual(updatedArgs?.data.rawResponse, { text: '{"requiredSkills":[]}' });
    assert.ok(updatedArgs?.data.analyzedAt instanceof Date);
    assert.equal((result as { id: string }).id, "ja-1");
  });

  it("records FAILED with the model error and raw response when generation fails", async () => {
    let updatedData: Record<string, unknown> | undefined;
    analysisDelegate.create = async () => ({ id: "ja-2" });
    analysisDelegate.update = async (args) => {
      updatedData = (args as { data: Record<string, unknown> }).data;
      return { id: "ja-2", status: "FAILED" };
    };
    geminiClient.generateStructuredResponse = async () => ({
      success: false,
      error: "Gemini returned malformed JSON",
      rawResponse: "not json",
    });

    const service = new JobAnalysisService();
    await service.analyzeJobDescription("user-1", "A role.");

    assert.equal(updatedData?.status, "FAILED");
    assert.equal(updatedData?.errorMessage, "Gemini returned malformed JSON");
    assert.deepEqual(updatedData?.rawResponse, { text: "not json" });
    assert.equal(updatedData?.analyzedAt, undefined);
  });

  it("includes the owned job's resume text and enforces job ownership", async () => {
    let createdData: Record<string, unknown> | undefined;
    let promptReceived = "";
    jobDelegate.findFirst = async () => ({
      id: "job-1",
      userId: "user-1",
      resume: { filePath: "/does/not/exist.pdf", fileName: "resume.pdf" },
    });
    analysisDelegate.create = async (args) => {
      createdData = (args as { data: Record<string, unknown> }).data;
      return { id: "ja-3" };
    };
    analysisDelegate.update = async () => ({ id: "ja-3" });
    geminiClient.generateStructuredResponse = async (prompt) => {
      promptReceived = prompt;
      return { success: true, data: { ...validAnalysis, resumeMatchScore: null } };
    };

    const service = new JobAnalysisService();
    await service.analyzeJobDescription("user-1", "A role.", "job-1");

    assert.equal(createdData?.jobId, "job-1");
    assert.ok(promptReceived.includes("<resume>"));
    assert.ok(promptReceived.includes("[Binary file: resume.pdf - text extraction not yet supported]"));
    assert.ok(promptReceived.includes("Compare the resume"));

    jobDelegate.findFirst = async () => null;
    await expectApiError(
      () => service.analyzeJobDescription("user-1", "A role.", "job-foreign"),
      404,
    );
  });
});
