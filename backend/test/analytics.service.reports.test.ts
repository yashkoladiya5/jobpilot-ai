import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";
import { MS_PER_DAY } from "../src/utils/dates";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
  count: (args: unknown) => Promise<number>;
  groupBy: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;
const originalCount = delegate.count;
const originalGroupBy = delegate.groupBy;

afterEach(() => {
  delegate.findMany = originalFindMany;
  delegate.count = originalCount;
  delegate.groupBy = originalGroupBy;
});

describe("AnalyticsService.getPipelineAnalytics", () => {
  it("aggregates statuses, conversions, top companies and monthly trend", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [
        {
          status: "APPLIED",
          companyName: "Acme",
          appliedDate: new Date("2026-01-10T00:00:00Z"),
          updatedAt: new Date("2026-01-12T00:00:00Z"),
          role: "Engineer",
        },
        {
          status: "INTERVIEW",
          companyName: "Acme",
          appliedDate: new Date("2026-01-20T00:00:00Z"),
          updatedAt: new Date("2026-01-22T00:00:00Z"),
          role: "Engineer",
        },
        {
          status: "OFFER",
          companyName: "Beta",
          appliedDate: new Date("2026-02-05T00:00:00Z"),
          updatedAt: new Date("2026-02-07T00:00:00Z"),
          role: "Designer",
        },
      ];
    };

    const service = new AnalyticsService();
    const result = await service.getPipelineAnalytics("user-1");

    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.deepEqual(args?.select, {
      status: true,
      companyName: true,
      appliedDate: true,
      updatedAt: true,
      role: true,
    });
    assert.equal(result.totalApplications, 3);
    assert.deepEqual(
      result.byStatus.map((entry) => [entry.status, entry.count, entry.percentage]),
      [
        ["APPLIED", 1, 33],
        ["INTERVIEW", 1, 33],
        ["OFFER", 1, 33],
      ],
    );
    assert.deepEqual(result.conversionRates, {
      appliedToInterview: 100,
      interviewToOffer: 100,
      overallSuccessRate: 33,
    });
    assert.ok(Number.isFinite(result.averageDaysInPipeline));
    assert.ok(result.averageDaysInPipeline > 100);
    assert.deepEqual(result.topCompanies, [
      { company: "Acme", count: 2 },
      { company: "Beta", count: 1 },
    ]);
    assert.equal(result.recentActivity.length, 3);
    assert.deepEqual(result.recentActivity[0], {
      date: "2026-01-12T00:00:00.000Z",
      action: "APPLIED",
      company: "Acme",
      role: "Engineer",
    });
    assert.deepEqual(result.monthlyTrend, [
      { month: "2026-01", applications: 2, interviews: 1, offers: 0 },
      { month: "2026-02", applications: 1, interviews: 0, offers: 1 },
    ]);
  });

  it("keeps the same shape for an empty pipeline", async () => {
    delegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getPipelineAnalytics("user-1");

    assert.equal(result.totalApplications, 0);
    assert.deepEqual(result.byStatus, []);
    assert.deepEqual(result.conversionRates, {
      appliedToInterview: 0,
      interviewToOffer: 0,
      overallSuccessRate: 0,
    });
    assert.equal(result.averageDaysInPipeline, 0);
    assert.deepEqual(result.monthlyTrend, []);
  });
});

describe("AnalyticsService interview and weekly activity analytics", () => {
  it("returns interview company names and the five most recent interviews", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.count = async () => 7;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return Array.from({ length: 6 }, (_, index) => ({
        companyName: `Company ${index}`,
        role: "Engineer",
        updatedAt: new Date(Date.UTC(2026, 0, index + 1)),
      }));
    };

    const service = new AnalyticsService();
    const result = await service.getInterviewAnalytics("user-1");

    assert.equal(result.totalInterviews, 7);
    assert.equal(result.interviewCompanies.length, 6);
    assert.equal(result.recentInterviews.length, 5);
    assert.equal(result.recentInterviews[0].company, "Company 0");
    assert.deepEqual(args?.where, { userId: "user-1", status: "INTERVIEW" });
    assert.deepEqual(args?.orderBy, { updatedAt: "desc" });
    assert.equal(args?.take, 1000);
  });

  it("summarizes the current week with unique active companies", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [
        { status: "INTERVIEW", companyName: "Acme" },
        { status: "OFFER", companyName: "Beta" },
        { status: "REJECTED", companyName: "Gamma" },
        { status: "APPLIED", companyName: "Acme" },
        { status: "INTERVIEW", companyName: "Beta" },
      ];
    };

    const service = new AnalyticsService();
    const result = await service.getWeeklyActivitySummary("user-1");

    assert.equal(result.timeframe, "Last 7 days");
    assert.equal(result.totalApplied, 5);
    assert.equal(result.interviewCount, 2);
    assert.equal(result.offerCount, 1);
    assert.equal(result.rejectionCount, 1);
    assert.deepEqual(result.activeCompanies, ["Acme", "Beta", "Gamma"]);
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.deepEqual(args?.select, { status: true, companyName: true });
    const where = args?.where as { userId: string; createdAt: { gte: Date } };
    assert.equal(where.userId, "user-1");
    assert.ok(where.createdAt.gte instanceof Date);
  });
});

describe("AnalyticsService.getWeeklyProductivityScore", () => {
  const runWith = async (apps: number, rows: Array<{ status: string; count: number }>) => {
    delegate.count = async () => apps;
    delegate.groupBy = async () =>
      rows.map((row) => ({ status: row.status, _count: { _all: row.count } }));
    const service = new AnalyticsService();
    return service.getWeeklyProductivityScore("user-1");
  };

  it("starts at zero with a momentum prompt", async () => {
    const result = await runWith(0, []);
    assert.equal(result.weeklyProductivityScore, 0);
    assert.equal(result.rating, "Needs Momentum");
    assert.match(result.insights, /at least 3 jobs/);
  });

  it("hits the steady-progress boundary at forty points", async () => {
    const result = await runWith(4, [{ status: "APPLIED", count: 4 }]);
    assert.equal(result.weeklyProductivityScore, 40);
    assert.equal(result.rating, "Steady Progress");
    assert.deepEqual(result.breakdown, {
      applicationsSubmitted: 4,
      interviewsScheduled: 0,
      offersReceived: 0,
    });
    assert.match(result.insights, /Keep up the great work/);
  });

  it("caps progress bonuses at one hundred and rates highly productive", async () => {
    const result = await runWith(4, [
      { status: "APPLIED", count: 2 },
      { status: "INTERVIEW", count: 1 },
      { status: "OFFER", count: 1 },
    ]);
    // 40 applications + 25 interview + 50 offer = 115 -> capped at 100.
    assert.equal(result.weeklyProductivityScore, 100);
    assert.equal(result.rating, "Highly Productive");
  });
});

describe("AnalyticsService.getApplicationVelocityTrend", () => {
  const runWith = async (recent: number, previous: number) => {
    delegate.count = async (args) => {
      const where = (args as { where: { createdAt: { lt?: Date } } }).where;
      return where.createdAt.lt ? previous : recent;
    };
    const service = new AnalyticsService();
    return service.getApplicationVelocityTrend("user-1");
  };

  it("classifies growth, decline and stable periods with twenty-percent bounds", async () => {
    const increasing = await runWith(12, 10);
    assert.equal(increasing.trend, "Increasing");
    assert.equal(increasing.changePercentage, 20);
    assert.match(increasing.insights, /maintaining or growing/);

    const decreasing = await runWith(8, 10);
    assert.equal(decreasing.trend, "Decreasing");
    assert.equal(decreasing.changePercentage, -20);
    assert.match(decreasing.insights, /dropped compared to the previous period/);

    const stable = await runWith(11, 10);
    assert.equal(stable.trend, "Stable");
    assert.equal(stable.changePercentage, 10);
  });

  it("treats growth from a zero baseline as a hundred percent increase", async () => {
    const grown = await runWith(2, 0);
    assert.equal(grown.trend, "Increasing");
    assert.equal(grown.changePercentage, 100);

    const idle = await runWith(0, 0);
    assert.equal(idle.trend, "Stable");
    assert.equal(idle.changePercentage, 0);
  });
});

describe("AnalyticsService.getInterviewSuccessRateTrend", () => {
  const runWith = async (state: {
    recentInterviews: number;
    recentOffers: number;
    pastInterviews: number;
    pastOffers: number;
  }) => {
    delegate.count = async (args) => {
      const where = (args as {
        where: { status: unknown; updatedAt: { lt?: Date } };
      }).where;
      const isPast = Boolean(where.updatedAt.lt);
      if (where.status === "OFFER") {
        return isPast ? state.pastOffers : state.recentOffers;
      }
      return isPast ? state.pastInterviews : state.recentInterviews;
    };
    const service = new AnalyticsService();
    return service.getInterviewSuccessRateTrend("user-1");
  };

  it("reports improving, declining, stable and empty windows", async () => {
    const improving = await runWith({
      recentInterviews: 4,
      recentOffers: 2,
      pastInterviews: 4,
      pastOffers: 1,
    });
    assert.equal(improving.recentSuccessRate, 50);
    assert.equal(improving.pastSuccessRate, 25);
    assert.equal(improving.improvement, 25);
    assert.equal(improving.trend, "Improving");

    const declining = await runWith({
      recentInterviews: 4,
      recentOffers: 1,
      pastInterviews: 4,
      pastOffers: 2,
    });
    assert.equal(declining.trend, "Declining");
    assert.equal(declining.improvement, -25);

    const stable = await runWith({
      recentInterviews: 4,
      recentOffers: 2,
      pastInterviews: 2,
      pastOffers: 1,
    });
    assert.equal(stable.trend, "Stable");
    assert.equal(stable.improvement, 0);

    const empty = await runWith({
      recentInterviews: 0,
      recentOffers: 0,
      pastInterviews: 0,
      pastOffers: 0,
    });
    assert.equal(empty.recentSuccessRate, 0);
    assert.equal(empty.trend, "Stable");
  });
});

describe("AnalyticsService.getApplicationStreakReport", () => {
  const now = new Date();
  const todayUtcNoon = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    12,
  );
  const dayNoon = (offset: number) => new Date(todayUtcNoon - offset * MS_PER_DAY);

  it("counts the live streak including today", async () => {
    delegate.findMany = async () =>
      [0, 1, 2].map((offset) => ({ appliedDate: dayNoon(offset) }));

    const service = new AnalyticsService();
    const result = await service.getApplicationStreakReport("user-1");

    assert.equal(result.totalApplications, 3);
    assert.equal(result.distinctApplicationDays, 3);
    assert.equal(result.currentStreak, 3);
    assert.equal(result.longestStreak, 3);
    assert.match(result.message, /3-day application streak \(best: 3\)/);
  });

  it("keeps the streak alive through yesterday's grace day", async () => {
    delegate.findMany = async () =>
      [1, 2].map((offset) => ({ appliedDate: dayNoon(offset) }));

    const service = new AnalyticsService();
    const result = await service.getApplicationStreakReport("user-1");

    assert.equal(result.currentStreak, 2);
    assert.equal(result.longestStreak, 2);
    assert.match(result.message, /on a 2-day/);
  });

  it("reports the best past run when the current streak is broken", async () => {
    delegate.findMany = async () =>
      [5, 6, 10].map((offset) => ({ appliedDate: dayNoon(offset) }));

    const service = new AnalyticsService();
    const result = await service.getApplicationStreakReport("user-1");

    assert.equal(result.currentStreak, 0);
    assert.equal(result.longestStreak, 2);
    assert.match(result.message, /No active streak — your best run was 2 day\(s\)/);
  });

  it("asks for a first application on an empty history", async () => {
    delegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getApplicationStreakReport("user-1");

    assert.equal(result.totalApplications, 0);
    assert.equal(result.currentStreak, 0);
    assert.equal(result.longestStreak, 0);
    assert.equal(result.message, "Apply to your first job to start a streak.");
  });
});

describe("AnalyticsService stage velocity and response benchmark branches", () => {
  it("weights stage velocity by volume and names the bottleneck stage", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [
        {
          status: "APPLIED",
          appliedDate: new Date("2026-01-01T00:00:00Z"),
          updatedAt: new Date("2026-01-03T00:00:00Z"),
        },
        {
          status: "APPLIED",
          appliedDate: new Date("2026-01-01T00:00:00Z"),
          updatedAt: new Date("2026-01-05T00:00:00Z"),
        },
        {
          status: "INTERVIEW",
          appliedDate: new Date("2026-01-01T00:00:00Z"),
          updatedAt: new Date("2026-01-11T00:00:00Z"),
        },
      ];
    };

    const service = new AnalyticsService();
    const result = await service.getStageVelocityBreakdown("user-1");

    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.select, { status: true, appliedDate: true, updatedAt: true });
    assert.equal(result.totalApplications, 3);
    assert.deepEqual(result.stages, [
      { status: "INTERVIEW", count: 1, avgDaysInStage: 10, slowestDays: 10 },
      { status: "APPLIED", count: 2, avgDaysInStage: 3, slowestDays: 4 },
    ]);
    assert.equal(result.averageDaysPerApplication, 5.3);
    assert.equal(result.bottleneckStage, "INTERVIEW");
    assert.match(result.message, /interview is the slowest stage at 10 day\(s\)/);
  });

  it("uses the midpoint of two durations for the response-time median", async () => {
    delegate.findMany = async () => [
      {
        companyName: "SlowCo",
        status: "REJECTED",
        appliedDate: new Date("2026-01-01T00:00:00Z"),
        updatedAt: new Date("2026-01-07T00:00:00Z"),
      },
      {
        companyName: "FastCo",
        status: "INTERVIEW",
        appliedDate: new Date("2026-01-01T00:00:00Z"),
        updatedAt: new Date("2026-01-03T00:00:00Z"),
      },
    ];

    const service = new AnalyticsService();
    const result = await service.getResponseTimeBenchmark("user-1");

    assert.equal(result.decidedApplications, 2);
    assert.equal(result.medianResponseDays, 4);
    assert.deepEqual(result.buckets, {
      under3Days: 1,
      threeToTenDays: 1,
      overTenDays: 0,
    });
    assert.deepEqual(
      result.fastestDecisions.map((entry) => [entry.company, entry.days]),
      [
        ["FastCo", 2],
        ["SlowCo", 6],
      ],
    );
    assert.match(result.message, /within 4 days/);
  });
});
