import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
  findFirst: (args: unknown) => Promise<unknown>;
  groupBy: (args: unknown) => Promise<unknown[]>;
  count: (args: unknown) => Promise<number>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;
const originalFindFirst = delegate.findFirst;
const originalGroupBy = delegate.groupBy;
const originalCount = delegate.count;

afterEach(() => {
  delegate.findMany = originalFindMany;
  delegate.findFirst = originalFindFirst;
  delegate.groupBy = originalGroupBy;
  delegate.count = originalCount;
});

describe("AnalyticsService.getCareerGrowthPotential", () => {
  it("asks for data when the user has no applications", async () => {
    delegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getCareerGrowthPotential("user-1");

    assert.equal(result.hasData, false);
    assert.equal(result.potentialScore, 0);
    assert.deepEqual(result.nextLevelRoles, []);
  });

  it("promotes a junior role to mid-level titles", async () => {
    delegate.findMany = async () => [{ role: "Junior Developer" }];

    const service = new AnalyticsService();
    const result = await service.getCareerGrowthPotential("user-1");

    assert.equal(result.hasData, true);
    assert.equal(result.currentEstimatedLevel, "Junior Level");
    assert.equal(result.targetNextLevel, "Mid-Level");
    assert.deepEqual(result.nextLevelRoles, [
      "Senior Developer",
      "Lead Developer",
    ]);
  });

  it("promotes a mid-level role to senior titles", async () => {
    delegate.findMany = async () => [{ role: "Software Engineer" }];

    const service = new AnalyticsService();
    const result = await service.getCareerGrowthPotential("user-1");

    assert.equal(result.currentEstimatedLevel, "Mid-Level");
    assert.equal(result.targetNextLevel, "Senior Level");
    assert.deepEqual(result.nextLevelRoles, [
      "Senior Software Engineer",
      "Lead Software Engineer",
    ]);
  });

  it("does not stack seniority prefixes for an already-senior role", async () => {
    delegate.findMany = async () => [{ role: "Senior Engineer" }];

    const service = new AnalyticsService();
    const result = await service.getCareerGrowthPotential("user-1");

    assert.equal(result.currentEstimatedLevel, "Senior Level");
    assert.equal(result.targetNextLevel, "Staff/Lead Level");
    assert.deepEqual(result.nextLevelRoles, ["Staff Engineer", "Lead Engineer"]);
  });
});

describe("AnalyticsService.getPeerComparisonAnalytics", () => {
  it("returns no metrics when the user has no applications", async () => {
    delegate.groupBy = async () => [];
    delegate.count = async () => 0;
    delegate.findFirst = async () => null;

    const service = new AnalyticsService();
    const result = await service.getPeerComparisonAnalytics("user-1");

    assert.equal(result.hasData, false);
    assert.equal(result.metrics, null);
    assert.match(result.message, /Apply to more jobs/);
  });

  it("compares above-average interview performance against peers", async () => {
    delegate.groupBy = async () => [
      { status: "APPLIED", _count: { _all: 4 } },
      { status: "INTERVIEW", _count: { _all: 1 } },
    ];
    delegate.count = async () => 5;
    delegate.findFirst = async () => null;

    const service = new AnalyticsService();
    const result = await service.getPeerComparisonAnalytics("user-1");

    assert.equal(result.hasData, true);
    assert.equal(result.roleAnalyzed, "Your role");
    assert.equal(result.metrics?.interviewRate.user, 20);
    assert.equal(result.metrics?.interviewRate.percentile, "Top 25%");
    assert.equal(result.metrics?.offerRate.user, 0);
    assert.equal(result.metrics?.offerRate.percentile, "Bottom 50%");
    assert.match(result.summary, /performing better than average/);
  });

  it("flags below-average performance when no interviews were reached", async () => {
    delegate.groupBy = async () => [
      { status: "APPLIED", _count: { _all: 10 } },
    ];
    delegate.count = async () => 10;
    delegate.findFirst = async () => ({ role: "Data Analyst" });

    const service = new AnalyticsService();
    const result = await service.getPeerComparisonAnalytics("user-1");

    assert.equal(result.roleAnalyzed, "Data Analyst");
    assert.equal(result.metrics?.interviewRate.user, 0);
    assert.equal(result.metrics?.interviewRate.percentile, "Bottom 50%");
    assert.match(result.summary, /below average/);
  });
});

describe("AnalyticsService.getJobSourceAnalytics", () => {
  it("classifies every known source, skips null urls and ranks by volume", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [
        { jobUrl: "https://www.linkedin.com/jobs/1", status: "INTERVIEW" },
        { jobUrl: "https://linkedin.com/jobs/2", status: "OFFER" },
        { jobUrl: "https://indeed.com/job/3", status: "APPLIED" },
        { jobUrl: "https://glassdoor.com/job/4", status: "INTERVIEW" },
        { jobUrl: "https://boards.greenhouse.io/acme/5", status: "APPLIED" },
        { jobUrl: "https://jobs.lever.co/acme/6", status: "REJECTED" },
        { jobUrl: "https://careers.example.com/7", status: "APPLIED" },
        { jobUrl: null, status: "APPLIED" },
      ];
    };

    const service = new AnalyticsService();
    const result = await service.getJobSourceAnalytics("user-1");

    assert.deepEqual(args?.where, { userId: "user-1", jobUrl: { not: null } });
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(args?.take, 1000);

    const bySource = new Map(result.map((entry) => [entry.source, entry]));
    assert.equal(bySource.size, 6);
    assert.deepEqual(bySource.get("LinkedIn"), {
      source: "LinkedIn",
      totalApplications: 2,
      interviewRate: 50,
      offerRate: 50,
    });
    assert.equal(bySource.get("Indeed")?.interviewRate, 0);
    assert.equal(bySource.get("Glassdoor")?.interviewRate, 100);
    assert.equal(bySource.get("Greenhouse")?.totalApplications, 1);
    assert.equal(bySource.get("Lever")?.offerRate, 0);
    assert.equal(bySource.get("Other")?.totalApplications, 1);
    // Results are sorted by total volume descending.
    assert.equal(result[0].source, "LinkedIn");
  });
});
