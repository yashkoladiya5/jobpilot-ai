import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";
import { ApiError } from "../src/utils/ApiError";
import { MS_PER_DAY } from "../src/utils/dates";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
  count: (args: unknown) => Promise<number>;
}

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindMany = delegate.findMany;
const originalCount = delegate.count;
const originalUserFindUnique = userDelegate.findUnique;

afterEach(() => {
  delegate.findMany = originalFindMany;
  delegate.count = originalCount;
  userDelegate.findUnique = originalUserFindUnique;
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

const mockUser = (exists = true) => {
  userDelegate.findUnique = async () =>
    exists ? { id: "user-1", email: "user@example.com" } : null;
};

/**
 * UTC-noon anchors: dateKey buckets by the UTC calendar day, and noon keeps
 * every fixture day safely inside its own bucket regardless of the local
 * time the test runs.
 */
const todayUtcNoon = (() => {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12);
})();
const dayNoon = (daysAgo: number) => new Date(todayUtcNoon - daysAgo * MS_PER_DAY);

const applicationsOn = (days: number[], perDay: number) =>
  days.flatMap((day) =>
    Array.from({ length: perDay }, () => ({ createdAt: dayNoon(day) })),
  );

describe("DashboardService.getGoalStreaks", () => {
  it("counts the current and longest streaks from active days", async () => {
    let args: { where: Record<string, unknown>; take: number } | undefined;
    delegate.findMany = async (a) => {
      args = a as typeof args;
      return applicationsOn([0, 1, 2], 1);
    };

    const service = new DashboardService();
    const result = await service.getGoalStreaks("user-1");

    // The scan stays bounded to the 30-day window.
    assert.equal(args?.take, 500);
    assert.equal(result.currentStreakDays, 3);
    assert.equal(result.longestStreakDays, 3);
    assert.equal(result.totalGoalDaysMet, 3);
    assert.match(result.message, /3-day streak/);
  });

  it("reports no streak for an inactive account", async () => {
    delegate.findMany = async () => [];

    const service = new DashboardService();
    const result = await service.getGoalStreaks("user-1");

    assert.equal(result.currentStreakDays, 0);
    assert.equal(result.longestStreakDays, 0);
    assert.equal(result.totalGoalDaysMet, 0);
    assert.match(result.message, /Start applying today/);
  });

  it("does not count a streak that broke before today", async () => {
    // Active 5 days ago but not today or yesterday: the streak is broken.
    delegate.findMany = async () => applicationsOn([5], 2);

    const service = new DashboardService();
    const result = await service.getGoalStreaks("user-1");

    assert.equal(result.currentStreakDays, 0);
    assert.equal(result.longestStreakDays, 1);
    assert.equal(result.totalGoalDaysMet, 1);
  });
});

describe("DashboardService.getConsistencyTracker", () => {
  it("scores consistency from the 30-day active days", async () => {
    delegate.findMany = async () => applicationsOn([0, 1, 2], 1);

    const service = new DashboardService();
    const result = await service.getConsistencyTracker("user-1");

    assert.equal(result.activeDaysLast30, 3);
    // round(3/30 * 100) = 10, below the 15% nudge threshold.
    assert.equal(result.consistencyScore, 10);
    assert.equal(result.currentStreak, 3);
    assert.match(result.message, /15 minutes a day/);
  });

  it("praises an extremely consistent account", async () => {
    const days = Array.from({ length: 20 }, (_, i) => i);
    delegate.findMany = async () => applicationsOn(days, 1);

    const service = new DashboardService();
    const result = await service.getConsistencyTracker("user-1");

    assert.equal(result.activeDaysLast30, 20);
    // round(20/30 * 100) = 67, above the 50% praise threshold.
    assert.equal(result.consistencyScore, 67);
    assert.match(result.message, /extremely consistent/i);
  });

  it("keeps the default message for a moderate pace", async () => {
    delegate.findMany = async () => applicationsOn([0, 3, 7, 12, 20], 1);

    const service = new DashboardService();
    const result = await service.getConsistencyTracker("user-1");

    assert.equal(result.consistencyScore, 17);
    assert.match(result.message, /Keep it up/);
  });
});

describe("DashboardService.getBurnoutPredictor", () => {
  it("reports low risk for a light application load", async () => {
    delegate.findMany = async () => applicationsOn([0, 2], 2);

    const service = new DashboardService();
    const result = await service.getBurnoutPredictor("user-1");

    assert.equal(result.riskLevel, "Low");
    assert.equal(result.score, 10);
    assert.deepEqual(result.metrics, {
      totalLast4Weeks: 4,
      activeDaysLast4Weeks: 2,
      maxAppsInOneDay: 2,
    });
    assert.match(result.message, /light application load/i);
  });

  it("flags binge applying concentrated in few days", async () => {
    // 45 applications across 5 days: over the 40 volume bar with few days.
    delegate.findMany = async () => applicationsOn([0, 1, 2, 3, 4], 9);

    const service = new DashboardService();
    const result = await service.getBurnoutPredictor("user-1");

    assert.equal(result.riskLevel, "Medium");
    assert.equal(result.score, 50);
    assert.equal(result.metrics.totalLast4Weeks, 45);
    assert.equal(result.metrics.activeDaysLast4Weeks, 5);
    assert.match(result.message, /binge applying/);
  });

  it("escalates to high risk for volume plus single-day spikes", async () => {
    // 20 applications in one day plus 60 spread over the other 7 days.
    const rows = [
      ...applicationsOn([0], 20),
      ...applicationsOn([1, 2, 3, 4, 5, 6, 7], Math.ceil(60 / 7)),
    ];
    delegate.findMany = async () => rows;

    const service = new DashboardService();
    const result = await service.getBurnoutPredictor("user-1");

    // +50 binge volume, +30 single-day spike, +20 total volume = 100.
    assert.equal(result.riskLevel, "High");
    assert.ok(result.score >= 70);
    assert.equal(result.metrics.maxAppsInOneDay, 20);
    assert.match(result.message, /very intense pace/i);
    assert.match(result.recommendation, /Take a break/);
  });
});

describe("DashboardService.getMorningBriefing", () => {
  it("surfaces stale interview follow-ups as the top priority", async () => {
    delegate.findMany = async () => [
      { companyName: "Acme", role: "Engineer" },
      { companyName: "Beta", role: "Designer" },
    ];

    const service = new DashboardService();
    const result = await service.getMorningBriefing("user-1");

    assert.match(result.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(result.topPriority, "Follow up with Acme regarding the Engineer role.");
    assert.deepEqual(result.urgentTasks, [
      "Pending interview response from Acme",
      "Pending interview response from Beta",
    ]);
  });

  it("encourages a new application when nothing is urgent", async () => {
    delegate.findMany = async () => [];

    const service = new DashboardService();
    const result = await service.getMorningBriefing("user-1");

    assert.equal(result.topPriority, "Apply to at least one new role that excites you.");
    assert.deepEqual(result.urgentTasks, []);
  });
});

describe("DashboardService.generateWeeklyReport", () => {
  const mockCounts = (totals: {
    week: number;
    interview: number;
    rejected: number;
    pipeline: number;
  }) => {
    delegate.count = async (a) => {
      const where = (a as { where: Record<string, unknown> }).where;
      if (typeof where.status === "string") {
        return where.status === "INTERVIEW" ? totals.interview : totals.rejected;
      }
      if (where.status && typeof where.status === "object") return totals.pipeline;
      return totals.week;
    };
  };

  it("summarizes the week with momentum encouragement", async () => {
    mockCounts({ week: 8, interview: 2, rejected: 1, pipeline: 7 });
    delegate.findMany = async () => [
      { companyName: "Acme" },
      { companyName: "Beta" },
      { companyName: "Acme" },
    ];

    const service = new DashboardService();
    const result = await service.generateWeeklyReport("user-1");

    assert.equal(result.reportPeriod, "Last 7 Days");
    assert.deepEqual(result.metrics, {
      applicationsSent: 8,
      interviewsSecured: 2,
      rejections: 1,
      activeJobsInPipeline: 7,
    });
    assert.deepEqual(result.topCompaniesApplied, ["Acme", "Beta", "Acme"]);
    assert.match(result.encouragementMessage, /Incredible momentum/);
  });

  it("celebrates a single interview in a quiet week", async () => {
    mockCounts({ week: 3, interview: 1, rejected: 0, pipeline: 4 });
    delegate.findMany = async () => [];

    const service = new DashboardService();
    const result = await service.generateWeeklyReport("user-1");

    assert.match(result.encouragementMessage, /scored an interview/);
  });

  it("keeps pushing when the week was quiet", async () => {
    mockCounts({ week: 2, interview: 0, rejected: 0, pipeline: 3 });
    delegate.findMany = async () => [];

    const service = new DashboardService();
    const result = await service.generateWeeklyReport("user-1");

    assert.match(result.encouragementMessage, /Every week is a new opportunity/);
  });
});

describe("DashboardService preference updates", () => {
  it("requires at least one valid notification flag", async () => {
    const service = new DashboardService();
    await expectApiError(
      () => service.updateNotificationPreferences("user-1", {}),
      400,
    );
    await expectApiError(
      () => service.updateNotificationPreferences("user-1", { emailWeeklyReport: "yes" as never }),
      400,
    );

    const result = await service.updateNotificationPreferences("user-1", {
      emailWeeklyReport: false,
    });
    assert.deepEqual(result.preferencesUpdated, {
      emailWeeklyReport: false,
      pushDailyGoals: true,
    });
    assert.match(result.message, /updated successfully/);

    // A mixed payload with one valid and one invalid flag must be rejected.
    await expectApiError(
      () =>
        service.updateNotificationPreferences("user-1", {
          emailWeeklyReport: true,
          pushDailyGoals: "no" as never,
        }),
      400,
    );
  });

  it("requires at least one valid widget flag", async () => {
    const service = new DashboardService();
    await expectApiError(
      () => service.updateWidgetPreferences("user-1", {}),
      400,
    );

    const result = await service.updateWidgetPreferences("user-1", {
      showBurnout: false,
      showConsistency: true,
    });
    assert.deepEqual(result.widgetPreferences, {
      showBurnout: false,
      showGamification: true,
      showConsistency: true,
    });

    await expectApiError(
      () =>
        service.updateWidgetPreferences("user-1", {
          showBurnout: true,
          showConsistency: 1 as never,
        }),
      400,
    );
  });
});

describe("DashboardService alert and action-item clearing", () => {
  it("clears alerts and action items for an existing user", async () => {
    mockUser();

    const service = new DashboardService();
    const alerts = await service.dismissAllAlerts("user-1");
    assert.match(alerts.message, /non-critical alerts have been dismissed/);

    const items = await service.clearAllActionItems("user-1");
    assert.match(items.message, /marked as complete\/cleared/);
  });

  it("returns 404 when the user does not exist", async () => {
    mockUser(false);

    const service = new DashboardService();
    await expectApiError(() => service.dismissAllAlerts("missing"), 404);
    await expectApiError(() => service.clearAllActionItems("missing"), 404);
  });
});