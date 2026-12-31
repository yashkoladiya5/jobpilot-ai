import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { CareerInsightsService } from "../src/services/ai/career-insights.service";
import { ApiError } from "../src/utils/ApiError";

interface InsightDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  create: (args: unknown) => Promise<unknown>;
  deleteMany: (args: unknown) => Promise<{ count: number }>;
}

interface CountDelegate {
  count: (args: unknown) => Promise<number>;
}

interface JobApplicationDelegate {
  count: (args: unknown) => Promise<number>;
  groupBy: (args: unknown) => Promise<unknown[]>;
}

interface ResumeAnalysisDelegate {
  count: (args: unknown) => Promise<number>;
  aggregate: (args: unknown) => Promise<{ _avg: { atsScore: number | null } }>;
}

interface InterviewResultDelegate {
  aggregate: (args: unknown) => Promise<{ _avg: { overallScore: number | null } }>;
}

interface JobAnalysisDelegate {
  count: (args: unknown) => Promise<number>;
  aggregate: (args: unknown) => Promise<{ _avg: { resumeMatchScore: number | null } }>;
}

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

interface GeminiModule {
  generateStructuredResponse: (
    prompt: string,
    schema: unknown,
  ) => Promise<{ success: boolean; data?: unknown; error?: string }>;
}

const insightDelegate = prisma.careerInsight as unknown as InsightDelegate;
const jobApplicationDelegate = prisma.jobApplication as unknown as JobApplicationDelegate;
const resumeDelegate = prisma.resume as unknown as CountDelegate;
const resumeAnalysisDelegate = prisma.resumeAnalysis as unknown as ResumeAnalysisDelegate;
const interviewSessionDelegate = prisma.interviewSession as unknown as CountDelegate;
const interviewResultDelegate = prisma.interviewResult as unknown as InterviewResultDelegate;
const jobAnalysisDelegate = prisma.jobAnalysis as unknown as JobAnalysisDelegate;
const userDelegate = prisma.user as unknown as UserDelegate;
const geminiClient = require("../src/services/ai/gemini.client") as GeminiModule;
const originalFindFirst = insightDelegate.findFirst;
const originalCreate = insightDelegate.create;
const originalDeleteMany = insightDelegate.deleteMany;
const originalJobApplicationCount = jobApplicationDelegate.count;
const originalJobApplicationGroupBy = jobApplicationDelegate.groupBy;
const originalResumeCount = resumeDelegate.count;
const originalResumeAnalysisCount = resumeAnalysisDelegate.count;
const originalResumeAnalysisAggregate = resumeAnalysisDelegate.aggregate;
const originalInterviewSessionCount = interviewSessionDelegate.count;
const originalInterviewResultAggregate = interviewResultDelegate.aggregate;
const originalJobAnalysisCount = jobAnalysisDelegate.count;
const originalJobAnalysisAggregate = jobAnalysisDelegate.aggregate;
const originalUserFindUnique = userDelegate.findUnique;
const originalGenerate = geminiClient.generateStructuredResponse;
const originalTransaction = prisma.$transaction;

afterEach(() => {
  insightDelegate.findFirst = originalFindFirst;
  insightDelegate.create = originalCreate;
  insightDelegate.deleteMany = originalDeleteMany;
  jobApplicationDelegate.count = originalJobApplicationCount;
  jobApplicationDelegate.groupBy = originalJobApplicationGroupBy;
  resumeDelegate.count = originalResumeCount;
  resumeAnalysisDelegate.count = originalResumeAnalysisCount;
  resumeAnalysisDelegate.aggregate = originalResumeAnalysisAggregate;
  interviewSessionDelegate.count = originalInterviewSessionCount;
  interviewResultDelegate.aggregate = originalInterviewResultAggregate;
  jobAnalysisDelegate.count = originalJobAnalysisCount;
  jobAnalysisDelegate.aggregate = originalJobAnalysisAggregate;
  userDelegate.findUnique = originalUserFindUnique;
  geminiClient.generateStructuredResponse = originalGenerate;
  prisma.$transaction = originalTransaction;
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

const stubCareerData = () => {
  jobApplicationDelegate.count = async (args) => {
    const where = (args as { where?: { status?: string; appliedDate?: unknown } }).where ?? {};
    if (where.status === "INTERVIEW") return 2;
    if (where.status === "OFFER") return 1;
    if (where.status === "REJECTED") return 3;
    if (where.appliedDate) return 4;
    return 10;
  };
  jobApplicationDelegate.groupBy = async () => [
    { status: "APPLIED", _count: 5 },
    { status: "REJECTED", _count: 3 },
  ];
  resumeDelegate.count = async () => 3;
  resumeAnalysisDelegate.count = async () => 2;
  resumeAnalysisDelegate.aggregate = async () => ({ _avg: { atsScore: 74 } });
  interviewSessionDelegate.count = async () => 2;
  interviewResultDelegate.aggregate = async () => ({ _avg: { overallScore: 81 } });
  jobAnalysisDelegate.count = async () => 4;
  jobAnalysisDelegate.aggregate = async () => ({ _avg: { resumeMatchScore: 68 } });
};

describe("CareerInsightsService.computeInsights cached and persisted paths", () => {
  it("returns cached weekly insights without recomputing", async () => {
    let args: { where: Record<string, unknown> } | undefined;
    insightDelegate.findFirst = async (a) => {
      args = a as typeof args;
      return {
        careerScore: 70,
        interviewReadiness: null,
        resumeStrength: 80,
        jobMatchQuality: 60,
        applicationSuccessRate: 40,
        skillGaps: ["Docker", "AWS"],
        recommendations: ["Practice"],
      };
    };
    let generated = false;
    geminiClient.generateStructuredResponse = async () => {
      generated = true;
      return { success: false };
    };

    const service = new CareerInsightsService();
    const result = await service.computeInsights("user-1");

    assert.equal(generated, false);
    assert.deepEqual(args?.where.userId, "user-1");
    assert.ok(args?.where.weekStart instanceof Date);
    assert.equal(result.careerScore, 70);
    assert.equal(result.interviewReadiness, 0);
    assert.deepEqual(result.skillGaps, ["Docker", "AWS"]);
    assert.deepEqual(result.recommendations, ["Practice"]);
  });

  it("replaces the weekly row and stores the model output on success", async () => {
    insightDelegate.findFirst = async () => null;
    stubCareerData();
    const aiOutput = {
      careerScore: 84,
      interviewReadiness: 76,
      resumeStrength: 78,
      jobMatchQuality: 72,
      applicationSuccessRate: 30,
      skillGaps: ["Kubernetes"],
      recommendations: ["Highlight remote leadership"],
    };
    let promptSeen = "";
    geminiClient.generateStructuredResponse = async (prompt) => {
      promptSeen = prompt;
      return { success: true, data: aiOutput };
    };
    let deletedWhere: Record<string, unknown> | undefined;
    let createdData: Record<string, unknown> | undefined;
    insightDelegate.deleteMany = async (args) => {
      deletedWhere = (args as { where: Record<string, unknown> }).where;
      return { count: 1 };
    };
    insightDelegate.create = async (args) => {
      createdData = (args as { data: Record<string, unknown> }).data;
      return { id: "ci-new" };
    };
    prisma.$transaction = (async (operations: unknown[]) => Promise.all(operations)) as typeof prisma.$transaction;

    const service = new CareerInsightsService();
    const result = await service.computeInsights("user-1", { forceRefresh: true });

    assert.deepEqual(result, aiOutput);
    assert.match(promptSeen, /Total applications: 10/);
    assert.match(promptSeen, /Rejection rate: 30%/);
    assert.equal(deletedWhere?.userId, "user-1");
    assert.equal(createdData?.careerScore, 84);
    assert.deepEqual(createdData?.skillGaps, ["Kubernetes"]);
    assert.equal((createdData?.insightsData as { totalApplications: number }).totalApplications, 10);
    assert.ok(createdData?.weekStart instanceof Date);
  });
});

describe("CareerInsightsService.generateSalaryNegotiationPlan", () => {
  const stubUser = () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
  };

  it("classifies strong, balanced and diplomatic offers", async () => {
    stubUser();
    const service = new CareerInsightsService();

    const strong = await service.generateSalaryNegotiationPlan("user-1", 100000, 130000);
    assert.equal(strong.stance, "strong");
    assert.equal(strong.upliftPercent, 30);
    assert.equal(strong.counterTarget, 143000);
    assert.match(strong.message, /Healthy uplift/);

    const balanced = await service.generateSalaryNegotiationPlan("user-1", 100000, 110000);
    assert.equal(balanced.stance, "balanced");
    assert.equal(balanced.upliftPercent, 10);
    assert.equal(balanced.counterTarget, 118800);
    assert.match(balanced.message, /Modest uplift/);

    const diplomatic = await service.generateSalaryNegotiationPlan("user-1", 100000, 90000);
    assert.equal(diplomatic.stance, "diplomatic");
    assert.equal(diplomatic.upliftPercent, -10);
    assert.equal(diplomatic.counterTarget, 103500);
    assert.match(diplomatic.message, /below your current pay/);
    assert.equal(diplomatic.steps.length, 4);
  });

  it("handles a zero current salary without dividing by zero", async () => {
    stubUser();
    const service = new CareerInsightsService();
    const result = await service.generateSalaryNegotiationPlan("user-1", 0, 50000);

    assert.equal(result.stance, "strong");
    assert.ok(Number.isFinite(result.upliftPercent));
    assert.equal(result.upliftPercent, 5000000);
    assert.equal(result.counterTarget, 55000);
  });

  it("rejects invalid salaries with a 400 after verifying the user", async () => {
    stubUser();
    const service = new CareerInsightsService();
    for (const [currentSalary, offeredSalary] of [
      [-1, 50000],
      [50000, 0],
      [Number.NaN, 50000],
      [50000, Number.POSITIVE_INFINITY],
    ] as [number, number][]) {
      await expectApiError(
        () => service.generateSalaryNegotiationPlan("user-1", currentSalary, offeredSalary),
        400,
      );
    }
  });

  it("returns 404 when the user does not exist", async () => {
    userDelegate.findUnique = async () => null;
    const service = new CareerInsightsService();
    await expectApiError(
      () => service.generateSalaryNegotiationPlan("missing", 50000, 60000),
      404,
    );
  });
});
