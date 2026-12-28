import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
  count: (args: unknown) => Promise<number>;
}

interface AnalysisDelegate {
  count: (args: unknown) => Promise<number>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const analysisDelegate = prisma.jobAnalysis as unknown as AnalysisDelegate;
const originalJobFindMany = jobDelegate.findMany;
const originalJobCount = jobDelegate.count;
const originalAnalysisCount = analysisDelegate.count;

afterEach(() => {
  jobDelegate.findMany = originalJobFindMany;
  jobDelegate.count = originalJobCount;
  analysisDelegate.count = originalAnalysisCount;
});

describe("DashboardService.getActionItems", () => {
  it("suggests follow-ups when interviews are waiting", async () => {
    jobDelegate.findMany = async () => [
      { id: "job-1", companyName: "Acme", role: "Engineer" },
      { id: "job-2", companyName: "Beta", role: "Designer" },
    ];
    analysisDelegate.count = async () => 1;

    const service = new DashboardService();
    const result = await service.getActionItems("user-1");

    assert.equal(result.jobsNeedingFollowUp.length, 2);
    assert.equal(result.pendingAIAnalyses, 1);
    assert.equal(result.suggestedAction, "Follow up on your recent interviews.");
  });

  it("encourages new applications when nothing is waiting", async () => {
    jobDelegate.findMany = async () => [];
    analysisDelegate.count = async () => 0;

    const service = new DashboardService();
    const result = await service.getActionItems("user-1");

    assert.deepEqual(result.jobsNeedingFollowUp, []);
    assert.equal(result.pendingAIAnalyses, 0);
    assert.equal(result.suggestedAction, "Apply to some new jobs today!");
  });
});

describe("DashboardService.getDashboardSummary", () => {
  const mockCounts = (totals: { total: number; interview: number; offer: number }) => {
    jobDelegate.count = async (a) => {
      const status = (a as { where: { status?: string } }).where.status;
      if (status === "INTERVIEW") return totals.interview;
      if (status === "OFFER") return totals.offer;
      return totals.total;
    };
  };

  it("celebrates offers above all else", async () => {
    mockCounts({ total: 20, interview: 3, offer: 2 });

    const service = new DashboardService();
    const result = await service.getDashboardSummary("user-1");

    assert.equal(result.totalJobs, 20);
    assert.equal(result.offers, 2);
    assert.equal(result.summaryText, "Congratulations! You have 2 offer(s) to review.");
  });

  it("highlights in-progress interviews when there are no offers", async () => {
    mockCounts({ total: 20, interview: 3, offer: 0 });

    const service = new DashboardService();
    const result = await service.getDashboardSummary("user-1");

    assert.equal(result.summaryText, "You have 3 interview(s) in progress. Prepare well!");
  });

  it("acknowledges consistency for an active pipeline without stages", async () => {
    mockCounts({ total: 15, interview: 0, offer: 0 });

    const service = new DashboardService();
    const result = await service.getDashboardSummary("user-1");

    assert.equal(result.summaryText, "You've been applying consistently. The right opportunity is coming.");
  });

  it("greets a small pipeline with the default message", async () => {
    mockCounts({ total: 5, interview: 0, offer: 0 });

    const service = new DashboardService();
    const result = await service.getDashboardSummary("user-1");

    assert.equal(result.summaryText, "You're off to a great start. Keep applying!");
  });
});