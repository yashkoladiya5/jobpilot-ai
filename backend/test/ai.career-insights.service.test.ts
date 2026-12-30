import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { CareerInsightsService } from "../src/services/ai/career-insights.service";

interface InsightDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  findMany: (args: unknown) => Promise<unknown[]>;
  deleteMany: (args: unknown) => Promise<{ count: number }>;
}

interface JobApplicationDelegate {
  count: (args: unknown) => Promise<number>;
  groupBy: (args: unknown) => Promise<unknown[]>;
}

interface CountDelegate {
  count: (args: unknown) => Promise<number>;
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

const delegate = prisma.careerInsight as unknown as InsightDelegate;
const jobApplicationDelegate = prisma.jobApplication as unknown as JobApplicationDelegate;
const resumeDelegate = prisma.resume as unknown as CountDelegate;
const resumeAnalysisDelegate = prisma.resumeAnalysis as unknown as ResumeAnalysisDelegate;
const interviewSessionDelegate = prisma.interviewSession as unknown as CountDelegate;
const interviewResultDelegate = prisma.interviewResult as unknown as InterviewResultDelegate;
const jobAnalysisDelegate = prisma.jobAnalysis as unknown as JobAnalysisDelegate;
const originalFindFirst = delegate.findFirst;
const originalFindMany = delegate.findMany;
const originalDeleteMany = delegate.deleteMany;
const originalJobApplicationCount = jobApplicationDelegate.count;
const originalJobApplicationGroupBy = jobApplicationDelegate.groupBy;
const originalResumeCount = resumeDelegate.count;
const originalResumeAnalysisCount = resumeAnalysisDelegate.count;
const originalResumeAnalysisAggregate = resumeAnalysisDelegate.aggregate;
const originalInterviewSessionCount = interviewSessionDelegate.count;
const originalInterviewResultAggregate = interviewResultDelegate.aggregate;
const originalJobAnalysisCount = jobAnalysisDelegate.count;
const originalJobAnalysisAggregate = jobAnalysisDelegate.aggregate;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.findMany = originalFindMany;
  delegate.deleteMany = originalDeleteMany;
  jobApplicationDelegate.count = originalJobApplicationCount;
  jobApplicationDelegate.groupBy = originalJobApplicationGroupBy;
  resumeDelegate.count = originalResumeCount;
  resumeAnalysisDelegate.count = originalResumeAnalysisCount;
  resumeAnalysisDelegate.aggregate = originalResumeAnalysisAggregate;
  interviewSessionDelegate.count = originalInterviewSessionCount;
  interviewResultDelegate.aggregate = originalInterviewResultAggregate;
  jobAnalysisDelegate.count = originalJobAnalysisCount;
  jobAnalysisDelegate.aggregate = originalJobAnalysisAggregate;
});

describe("CareerInsightsService.getLatestInsights", () => {
  it("returns the newest insight for the user", async () => {
    let args: { where: Record<string, unknown>; orderBy: unknown } | undefined;
    delegate.findFirst = async (a) => {
      args = a as typeof args;
      return { id: "ci-1", userId: "user-1", careerScore: 72 };
    };

    const service = new CareerInsightsService();
    const latest = await service.getLatestInsights("user-1");

    assert.deepEqual(args?.where, { userId: "user-1" });
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.ok(latest);
    assert.equal(latest.id, "ci-1");
  });

  it("returns null before the first insight is computed", async () => {
    delegate.findFirst = async () => null;

    const service = new CareerInsightsService();
    const latest = await service.getLatestInsights("user-1");

    assert.equal(latest, null);
  });
});

describe("CareerInsightsService.getInsightsHistory", () => {
  it("lists the twelve most recent weekly snapshots", async () => {
    let args: { where: Record<string, unknown>; orderBy: unknown; take: number } | undefined;
    delegate.findMany = async (a) => {
      args = a as typeof args;
      return [];
    };

    const service = new CareerInsightsService();
    await service.getInsightsHistory("user-1");

    assert.deepEqual(args?.where, { userId: "user-1" });
    assert.deepEqual(args?.orderBy, { weekStart: "desc" });
    assert.equal(args?.take, 12);
  });
});

describe("CareerInsightsService.deleteInsightsHistory", () => {
  it("removes the user's history and reports the count", async () => {
    let args: { where: Record<string, unknown> } | undefined;
    delegate.deleteMany = async (a) => {
      args = a as typeof args;
      return { count: 4 };
    };

    const service = new CareerInsightsService();
    const result = await service.deleteInsightsHistory("user-1");

    assert.deepEqual(args?.where, { userId: "user-1" });
    assert.deepEqual(result, { count: 4 });
  });

  it("reports zero when there is nothing to delete", async () => {
    delegate.deleteMany = async () => ({ count: 0 });

    const service = new CareerInsightsService();
    const result = await service.deleteInsightsHistory("user-1");

    assert.deepEqual(result, { count: 0 });
  });
});

describe("CareerInsightsService.computeInsights fallback scoring", () => {
  it("preserves zero ATS and match averages instead of treating them as missing", async () => {
    jobApplicationDelegate.count = async (args) => {
      const where = (args as { where?: { status?: string; appliedDate?: unknown } }).where ?? {};
      if (typeof where.status === "string") return 0;
      return where.appliedDate ? 2 : 5;
    };
    jobApplicationDelegate.groupBy = async () => [];
    resumeDelegate.count = async () => 1;
    resumeAnalysisDelegate.count = async () => 1;
    resumeAnalysisDelegate.aggregate = async () => ({ _avg: { atsScore: 0 } });
    interviewSessionDelegate.count = async () => 0;
    interviewResultDelegate.aggregate = async () => ({ _avg: { overallScore: 0 } });
    jobAnalysisDelegate.count = async () => 1;
    jobAnalysisDelegate.aggregate = async () => ({ _avg: { resumeMatchScore: 0 } });

    // No GEMINI_API_KEY in tests, so computeInsights exercises the fallback.
    const service = new CareerInsightsService();
    const result = await service.computeInsights("user-1", { forceRefresh: true });

    // A real zero score must not be upgraded to the neutral 50 default.
    assert.equal(result.resumeStrength, 0);
    assert.equal(result.jobMatchQuality, 0);
    assert.equal(result.interviewReadiness, 20);
    assert.equal(result.applicationSuccessRate, 0);
    // 50 base + 5 for applications + 10 for an analyzed resume = 65.
    assert.equal(result.careerScore, 65);
    assert.deepEqual(result.skillGaps, []);
    assert.match(result.recommendations[0], /Upload and analyze/);
  });
});