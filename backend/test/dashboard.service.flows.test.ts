import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
  findFirst: (args: unknown) => Promise<unknown>;
  count: (args: unknown) => Promise<number>;
  groupBy: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;
const originalFindFirst = delegate.findFirst;
const originalCount = delegate.count;
const originalGroupBy = delegate.groupBy;

afterEach(() => {
  delegate.findMany = originalFindMany;
  delegate.findFirst = originalFindFirst;
  delegate.count = originalCount;
  delegate.groupBy = originalGroupBy;
});

describe("DashboardService.getUpcomingEvents", () => {
  it("stagger mocks upcoming interview events", async () => {
    let args: { where: Record<string, unknown>; orderBy: unknown; take: number } | undefined;
    delegate.findMany = async (a) => {
      args = a as typeof args;
      return [
        { id: "job-1", companyName: "Acme", role: "Engineer", updatedAt: new Date() },
        { id: "job-2", companyName: "Beta", role: "Designer", updatedAt: new Date() },
      ];
    };

    const service = new DashboardService();
    const result = await service.getUpcomingEvents("user-1");

    assert.deepEqual(args?.where, { userId: "user-1", status: "INTERVIEW" });
    assert.deepEqual(args?.orderBy, { updatedAt: "desc" });
    assert.equal(args?.take, 3);

    assert.equal(result.totalEvents, 2);
    assert.equal(result.events[0].title, "Interview with Acme");
    assert.equal(result.events[0].description, "Engineer - Technical Round");
    assert.equal(result.events[0].type, "INTERVIEW");
    // The mock dates stagger two and four days out.
    const now = Date.now();
    const first = new Date(result.events[0].date).getTime();
    const second = new Date(result.events[1].date).getTime();
    assert.ok(first > now + 2 * 24 * 60 * 60 * 1000 - 60_000);
    assert.ok(second > first);
  });

  it("returns no events without interviews", async () => {
    delegate.findMany = async () => [];

    const service = new DashboardService();
    const result = await service.getUpcomingEvents("user-1");

    assert.equal(result.totalEvents, 0);
    assert.deepEqual(result.events, []);
  });
});

describe("DashboardService.getDailyGoals", () => {
  const mockCount = (applicationsToday: number) => {
    delegate.count = async () => applicationsToday;
  };

  it("tracks today's applications against the three-job goal", async () => {
    mockCount(2);

    const service = new DashboardService();
    const result = await service.getDailyGoals("user-1");

    const applyGoal = result.goals.find((goal) => goal.id === "goal_1");
    assert.equal(applyGoal?.current, 2);
    assert.equal(applyGoal?.target, 3);
    assert.equal(applyGoal?.isCompleted, false);
    // round(2/3 * 50) = 33.
    assert.equal(result.overallProgress, 33);
  });

  it("completes the application goal at three applications", async () => {
    mockCount(3);

    const service = new DashboardService();
    const result = await service.getDailyGoals("user-1");

    const applyGoal = result.goals.find((goal) => goal.id === "goal_1");
    assert.equal(applyGoal?.isCompleted, true);
    assert.equal(result.overallProgress, 50);
  });

  it("clamps the progress at one hundred percent", async () => {
    mockCount(10);

    const service = new DashboardService();
    const result = await service.getDailyGoals("user-1");

    // 10/3 * 50 = 167 before clamping.
    assert.equal(result.overallProgress, 100);
  });

  it("returns both daily goals with an incomplete practice goal", async () => {
    mockCount(1);

    const service = new DashboardService();
    const result = await service.getDailyGoals("user-1");

    assert.ok(!Number.isNaN(Date.parse(result.date)));
    assert.equal(result.goals.length, 2);
    const practiceGoal = result.goals.find((goal) => goal.id === "goal_2");
    assert.equal(practiceGoal?.current, 0);
    assert.equal(practiceGoal?.target, 1);
    assert.equal(practiceGoal?.isCompleted, false);
    assert.equal(practiceGoal?.type, "PRACTICE");
  });
});

describe("DashboardService.getRecommendedJobs", () => {
  it("builds the ladder from the most recent application role", async () => {
    let args: { where: Record<string, unknown>; take: number; select: unknown } | undefined;
    delegate.findMany = async (a) => {
      args = a as typeof args;
      return [{ role: "Engineer" }];
    };

    const service = new DashboardService();
    const recommendations = await service.getRecommendedJobs("user-1");

    assert.deepEqual(args?.where, { userId: "user-1" });
    assert.equal(args?.take, 5);
    assert.deepEqual(args?.select, { role: true });

    assert.deepEqual(
      recommendations.map((rec) => rec.title),
      ["Senior Engineer", "Engineer", "Lead Engineer"],
    );
  });

  it("falls back to the default role ladder for a new account", async () => {
    delegate.findMany = async () => [];

    const service = new DashboardService();
    const recommendations = await service.getRecommendedJobs("user-1");

    assert.deepEqual(
      recommendations.map((rec) => rec.title),
      ["Senior Software Engineer", "Software Engineer", "Lead Software Engineer"],
    );
  });
});

describe("DashboardService.getWeeklySnapshot", () => {
  it("compares this week against last week and counts statuses", async () => {
    delegate.groupBy = async () => [
      { status: "APPLIED", _count: { _all: 4 } },
      { status: "INTERVIEW", _count: { _all: 2 } },
      { status: "OFFER", _count: { _all: 1 } },
    ];
    delegate.count = async () => 10;
    delegate.findFirst = async () => ({ companyName: "Acme" });

    const service = new DashboardService();
    const result = await service.getWeeklySnapshot("user-1");

    assert.equal(result.timeframe, "Last 7 days");
    assert.equal(result.applicationsSubmitted, 7);
    // (7 - 10) / 10 = -30%.
    assert.equal(result.comparisonToLastWeek, "-30%");
    assert.equal(result.interviewsScheduled, 2);
    assert.equal(result.offersReceived, 1);
    assert.equal(result.topCompanyThisWeek, "Acme");
  });

  it("reports a hundred percent growth from a zero baseline", async () => {
    delegate.groupBy = async () => [{ status: "APPLIED", _count: { _all: 3 } }];
    delegate.count = async () => 0;
    delegate.findFirst = async () => null;

    const service = new DashboardService();
    const result = await service.getWeeklySnapshot("user-1");

    assert.equal(result.applicationsSubmitted, 3);
    assert.equal(result.comparisonToLastWeek, "+100%");
    assert.equal(result.topCompanyThisWeek, "None yet");
  });
});

describe("DashboardService.getTopSkillsTrending", () => {
  it("selects the engineering skill set for engineer roles", async () => {
    let args: { where: Record<string, unknown>; orderBy: unknown; take: number } | undefined;
    delegate.findMany = async (a) => {
      args = a as typeof args;
      return [{ role: "Flutter Engineer", companyName: "Acme" }];
    };

    const service = new DashboardService();
    const result = await service.getTopSkillsTrending("user-1");

    assert.deepEqual(args?.where, { userId: "user-1" });
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(args?.take, 15);

    assert.equal(result.basedOnRole, "Flutter Engineer");
    assert.deepEqual(
      result.trending.map((entry) => entry.skill),
      ["TypeScript", "React", "GraphQL", "Docker"],
    );
  });

  it("selects the data skill set for data roles", async () => {
    delegate.findMany = async () => [{ role: "Data Scientist", companyName: "Beta" }];

    const service = new DashboardService();
    const result = await service.getTopSkillsTrending("user-1");

    assert.deepEqual(
      result.trending.map((entry) => entry.skill),
      ["Python", "SQL", "Airflow"],
    );
  });

  it("falls back to the generic skill set for other roles", async () => {
    delegate.findMany = async () => [{ role: "Product Manager", companyName: "Beta" }];

    const service = new DashboardService();
    const result = await service.getTopSkillsTrending("user-1");

    assert.deepEqual(
      result.trending.map((entry) => entry.skill),
      ["Communication", "Project Management"],
    );
  });

  it("asks the user to apply first when there is no history", async () => {
    delegate.findMany = async () => [];

    const service = new DashboardService();
    const result = await service.getTopSkillsTrending("user-1");

    assert.match(result.message, /Apply to jobs/);
    assert.deepEqual(result.trending, []);
  });
});