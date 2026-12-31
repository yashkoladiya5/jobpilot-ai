import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";
import { ApiError } from "../src/utils/ApiError";

interface JobDelegate {
  count: (args: unknown) => Promise<number>;
}

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const userDelegate = prisma.user as unknown as UserDelegate;

const originalCount = jobDelegate.count;
const originalResumeFindFirst = resumeDelegate.findFirst;
const originalUserFindUnique = userDelegate.findUnique;
const originalRandom = Math.random;

afterEach(() => {
  jobDelegate.count = originalCount;
  resumeDelegate.findFirst = originalResumeFindFirst;
  userDelegate.findUnique = originalUserFindUnique;
  Math.random = originalRandom;
});

describe("AnalyticsService.getProfileVisibilityScore", () => {
  it("scores a low-visibility account without a primary resume", async () => {
    let resumeArgs: Record<string, unknown> | undefined;
    jobDelegate.count = async () => 0;
    resumeDelegate.findFirst = async (a) => {
      resumeArgs = a as Record<string, unknown>;
      return null;
    };

    const service = new AnalyticsService();
    const result = await service.getProfileVisibilityScore("user-1");

    assert.equal(result.visibilityScore, 50);
    assert.equal(result.visibilityLevel, "Low");
    assert.deepEqual(result.factors[0], {
      name: "Primary Resume Uploaded",
      status: "Incomplete",
      impact: "High",
    });
    assert.equal(result.factors[1].status, "0 in last 30 days");
    assert.match(result.message, /Boost your visibility/);
    assert.deepEqual(resumeArgs?.where, { userId: "user-1", isPrimary: true });
  });

  it("scores a medium-visibility account with resume and light activity", async () => {
    jobDelegate.count = async () => 3;
    resumeDelegate.findFirst = async () => ({ id: "resume-1" });

    const service = new AnalyticsService();
    const result = await service.getProfileVisibilityScore("user-1");

    // 50 base + 20 resume + 6 from three applications.
    assert.equal(result.visibilityScore, 76);
    assert.equal(result.visibilityLevel, "Medium");
    assert.equal(result.factors[0].status, "Complete");
    assert.equal(result.factors[1].status, "3 in last 30 days");
  });

  it("caps activity points for a highly visible profile", async () => {
    jobDelegate.count = async () => 40;
    resumeDelegate.findFirst = async () => ({ id: "resume-1" });

    const service = new AnalyticsService();
    const result = await service.getProfileVisibilityScore("user-1");

    // 50 base + 20 resume + min(30, 80) = 100.
    assert.equal(result.visibilityScore, 100);
    assert.equal(result.visibilityLevel, "High");
    assert.match(result.message, /visibility is great/);
  });
});

describe("AnalyticsService.getProfileViewsHistory", () => {
  it("generates a 30-day series with consistent aggregate metrics", async () => {
    const service = new AnalyticsService();
    const result = await service.getProfileViewsHistory("user-1");

    assert.equal(result.timeframe, "Last 30 Days");
    assert.equal(result.trendData.length, 30);
    assert.equal(
      result.totalViews,
      result.trendData.reduce((sum, entry) => sum + entry.views, 0),
    );
    assert.equal(result.dailyAverage, Math.round(result.totalViews / 30));
    for (const entry of result.trendData) {
      assert.match(entry.date, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(entry.views >= 10 && entry.views <= 59);
    }
    assert.equal(
      result.trendData[29].date,
      new Date().toISOString().slice(0, 10),
    );
  });
});

describe("AnalyticsService.getUserRetentionStats", () => {
  const mockUserAgeDays = (ageDays: number, exists = true) => {
    userDelegate.findUnique = async () =>
      exists
        ? { id: "user-1", createdAt: new Date(Date.now() - ageDays * 24 * 60 * 60 * 1000) }
        : null;
  };

  it("classifies a highly active user", async () => {
    mockUserAgeDays(100);
    Math.random = () => 0.9; // 0.3 + 0.54 = 84% active days.

    const service = new AnalyticsService();
    const result = await service.getUserRetentionStats("user-1");

    assert.equal(result.accountAgeDays, 100);
    assert.equal(result.activeDays, 84);
    assert.equal(result.retentionRate, "84%");
    assert.equal(result.classification, "Highly Active");
  });

  it("classifies a regular user", async () => {
    mockUserAgeDays(100);
    Math.random = () => 0.5; // 60% active days.

    const service = new AnalyticsService();
    const result = await service.getUserRetentionStats("user-1");

    assert.equal(result.retentionRate, "60%");
    assert.equal(result.classification, "Regular User");
  });

  it("classifies an occasional user and keeps at least one active day", async () => {
    mockUserAgeDays(100);
    Math.random = () => 0; // 30% active days.

    const service = new AnalyticsService();
    const result = await service.getUserRetentionStats("user-1");

    assert.equal(result.retentionRate, "30%");
    assert.equal(result.classification, "Occasional User");
  });

  it("rejects a missing user with a 404", async () => {
    mockUserAgeDays(10, false);

    const service = new AnalyticsService();
    await assert.rejects(
      () => service.getUserRetentionStats("missing"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
  });
});

describe("AnalyticsService.getTimeToHirePredictor", () => {
  const runWith = async (state: {
    total: number;
    interviews: number;
    active: number;
  }) => {
    jobDelegate.count = async (args) => {
      const where = (args as { where: Record<string, unknown> }).where;
      if (where.status === "INTERVIEW") return state.interviews;
      if (where.status && typeof where.status === "object") return state.active;
      return state.total;
    };
    const service = new AnalyticsService();
    return service.getTimeToHirePredictor("user-1");
  };

  it("uses the pipeline momentum baseline for each interview scenario", async () => {
    const cases = [
      { total: 10, interviews: 3, active: 4, days: 21, confidence: "High" },
      { total: 10, interviews: 1, active: 2, days: 30, confidence: "High" },
      { total: 10, interviews: 2, active: 2, days: 45, confidence: "High" },
      { total: 25, interviews: 0, active: 5, days: 35, confidence: "Medium" },
      { total: 3, interviews: 0, active: 1, days: 60, confidence: "Medium" },
    ];

    for (const testCase of cases) {
      const result = await runWith(testCase);
      assert.equal(
        result.estimatedDaysToHire,
        testCase.days,
        `interviews=${testCase.interviews}, total=${testCase.total}`,
      );
      assert.equal(result.currentActiveInterviews, testCase.interviews);
      assert.equal(result.currentActiveApplications, testCase.active);
      assert.equal(result.confidence, testCase.confidence);
      assert.match(result.estimatedHireDate, /^\d{4}-\d{2}-\d{2}$/);
      assert.match(result.message, new RegExp(`${testCase.days} days`));
    }
  });
});
