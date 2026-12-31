import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { CareerInsightsService } from "../src/services/ai/career-insights.service";

interface InsightDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  deleteMany: (args: unknown) => Promise<{ count: number }>;
  create: (args: unknown) => Promise<unknown>;
}

interface CountDelegate {
  count: (args: unknown) => Promise<number>;
}

interface JobApplicationDelegate {
  count: (args: unknown) => Promise<number>;
  groupBy: (args: unknown) => Promise<unknown[]>;
}

interface AggregateDelegate {
  aggregate: (args: unknown) => Promise<{ _avg: Record<string, number | null> }>;
}

interface InterviewResultDelegate {
  aggregate: (args: unknown) => Promise<{ _avg: { overallScore: number | null } }>;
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
const resumeAnalysisDelegate = prisma.resumeAnalysis as unknown as AggregateDelegate & CountDelegate;
const interviewSessionDelegate = prisma.interviewSession as unknown as CountDelegate;
const interviewResultDelegate = prisma.interviewResult as unknown as InterviewResultDelegate;
const jobAnalysisDelegate = prisma.jobAnalysis as unknown as AggregateDelegate & CountDelegate;
const geminiClient = require("../src/services/ai/gemini.client") as GeminiModule;

const originals = {
  insightFindFirst: insightDelegate.findFirst,
  insightDeleteMany: insightDelegate.deleteMany,
  insightCreate: insightDelegate.create,
  jobCount: jobApplicationDelegate.count,
  jobGroupBy: jobApplicationDelegate.groupBy,
  resumeCount: resumeDelegate.count,
  resumeAnalysisCount: resumeAnalysisDelegate.count,
  resumeAnalysisAggregate: resumeAnalysisDelegate.aggregate,
  interviewSessionCount: interviewSessionDelegate.count,
  interviewResultAggregate: interviewResultDelegate.aggregate,
  jobAnalysisCount: jobAnalysisDelegate.count,
  jobAnalysisAggregate: jobAnalysisDelegate.aggregate,
  transaction: prisma.$transaction,
  generate: geminiClient.generateStructuredResponse,
};

afterEach(() => {
  insightDelegate.findFirst = originals.insightFindFirst;
  insightDelegate.deleteMany = originals.insightDeleteMany;
  insightDelegate.create = originals.insightCreate;
  jobApplicationDelegate.count = originals.jobCount;
  jobApplicationDelegate.groupBy = originals.jobGroupBy;
  resumeDelegate.count = originals.resumeCount;
  resumeAnalysisDelegate.count = originals.resumeAnalysisCount;
  resumeAnalysisDelegate.aggregate = originals.resumeAnalysisAggregate;
  interviewSessionDelegate.count = originals.interviewSessionCount;
  interviewResultDelegate.aggregate = originals.interviewResultAggregate;
  jobAnalysisDelegate.count = originals.jobAnalysisCount;
  jobAnalysisDelegate.aggregate = originals.jobAnalysisAggregate;
  prisma.$transaction = originals.transaction;
  geminiClient.generateStructuredResponse = originals.generate;
});

const stubPersistedFallback = () => {
  insightDelegate.findFirst = async () => null;
  insightDelegate.deleteMany = async () => ({ count: 1 });
  insightDelegate.create = async () => ({ id: "ci-1" });
  prisma.$transaction = (async (operations: unknown[]) =>
    Promise.all(operations)) as typeof prisma.$transaction;
  interviewResultDelegate.aggregate = async () => ({ _avg: { overallScore: 81 } });
  geminiClient.generateStructuredResponse = async () => ({
    success: false,
    error: "offline",
  });
};

describe("CareerInsightsService.computeInsights fallback formula", () => {
  it("applies every activity and quality bonus and clamps at one hundred", async () => {
    stubPersistedFallback();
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
      { status: "OFFER", _count: 1 },
    ];
    resumeDelegate.count = async () => 3;
    resumeAnalysisDelegate.count = async () => 2;
    resumeAnalysisDelegate.aggregate = async () => ({ _avg: { atsScore: 82 } });
    // Six completed interviews cap readiness at 100 (6 * 20 = 120).
    interviewSessionDelegate.count = async () => 6;
    jobAnalysisDelegate.count = async () => 4;
    jobAnalysisDelegate.aggregate = async () => ({ _avg: { resumeMatchScore: 76 } });

    const result = await new CareerInsightsService().computeInsights("user-1", {
      forceRefresh: true,
    });

    assert.equal(result.resumeStrength, 82);
    assert.equal(result.jobMatchQuality, 76);
    assert.equal(result.interviewReadiness, 100);
    assert.equal(result.applicationSuccessRate, 10);
    // 50 base + 5 apps + 10 interviews + 15 offers + 10 analysis + 10 ATS +
    // 10 match = 110, clamped to 100.
    assert.equal(result.careerScore, 100);
    assert.deepEqual(result.skillGaps, []);
    assert.match(result.recommendations[0], /Upload and analyze/);
  });

  it("returns neutral baselines when every metric is absent or null", async () => {
    stubPersistedFallback();
    jobApplicationDelegate.count = async () => 0;
    jobApplicationDelegate.groupBy = async () => [];
    resumeDelegate.count = async () => 0;
    resumeAnalysisDelegate.count = async () => 0;
    resumeAnalysisDelegate.aggregate = async () => ({ _avg: { atsScore: null } });
    interviewSessionDelegate.count = async () => 0;
    jobAnalysisDelegate.count = async () => 0;
    jobAnalysisDelegate.aggregate = async () => ({ _avg: { resumeMatchScore: null } });

    const result = await new CareerInsightsService().computeInsights("user-1", {
      forceRefresh: true,
    });

    assert.equal(result.careerScore, 50);
    assert.equal(result.interviewReadiness, 20);
    assert.equal(result.resumeStrength, 50);
    assert.equal(result.jobMatchQuality, 50);
    assert.equal(result.applicationSuccessRate, 0);
    assert.deepEqual(result.skillGaps, []);
  });

  it("returns zero-boundary values without persisting a fallback", async () => {
    stubPersistedFallback();
    jobApplicationDelegate.count = async () => 0;
    jobApplicationDelegate.groupBy = async () => [];
    resumeDelegate.count = async () => 0;
    resumeAnalysisDelegate.count = async () => 0;
    resumeAnalysisDelegate.aggregate = async () => ({ _avg: { atsScore: 0 } });
    interviewSessionDelegate.count = async () => 0;
    jobAnalysisDelegate.count = async () => 0;
    jobAnalysisDelegate.aggregate = async () => ({ _avg: { resumeMatchScore: 0 } });
    let created = false;
    insightDelegate.create = async () => {
      created = true;
      return { id: "ci-zero" };
    };

    const result = await new CareerInsightsService().computeInsights("user-1", {
      forceRefresh: true,
    });

    assert.equal(result.resumeStrength, 0);
    assert.equal(result.jobMatchQuality, 0);
    assert.equal(result.careerScore, 50);
    assert.equal(created, false);
  });
});
