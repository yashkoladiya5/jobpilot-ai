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

describe("AnalyticsService.getSkillDemandForecast", () => {
  it("defaults the base role when the user has no applications", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [];
    };

    const result = await new AnalyticsService().getSkillDemandForecast("user-1");

    assert.deepEqual(args?.where, { userId: "user-1" });
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(args?.take, 10);
    assert.equal(result.baseRole, "Software Engineer");
    assert.equal(result.forecastedSkills.length, 3);
    assert.match(result.insight, /Software Engineer/);
  });

  it("forecasts from the latest application role", async () => {
    delegate.findMany = async () => [{ role: "Data Engineer" }, { role: "Designer" }];

    const result = await new AnalyticsService().getSkillDemandForecast("user-1");

    assert.equal(result.baseRole, "Data Engineer");
    assert.match(result.insight, /Data Engineer/);
    assert.ok(result.forecastedSkills.some((entry) => entry.skill === "Rust"));
  });
});

describe("AnalyticsService.predictOfferProbability", () => {
  const mockState = (state: {
    total: number;
    rows: Array<{ status: string; count: number }>;
    recentUpdates: number;
  }) => {
    const countWheres: Array<Record<string, unknown>> = [];
    delegate.groupBy = async () =>
      state.rows.map((row) => ({ status: row.status, _count: { _all: row.count } }));
    delegate.count = async (args) => {
      const where = (args as { where: Record<string, unknown> }).where;
      countWheres.push(where);
      return where.updatedAt ? state.recentUpdates : state.total;
    };
    return countWheres;
  };

  it("returns a zero-probability prompt for an empty pipeline", async () => {
    mockState({ total: 0, rows: [], recentUpdates: 0 });

    const result = await new AnalyticsService().predictOfferProbability("user-1");

    assert.equal(result.offerProbabilityPercent, 0);
    assert.match(result.factorAnalysis, /Insufficient data/);
    assert.match(result.message, /Apply to more jobs/);
  });

  it("adds interview and offer credit for an active recent pipeline", async () => {
    const countWheres = mockState({
      total: 10,
      rows: [
        { status: "APPLIED", count: 7 },
        { status: "INTERVIEW", count: 2 },
        { status: "OFFER", count: 1 },
      ],
      recentUpdates: 4,
    });

    const result = await new AnalyticsService().predictOfferProbability("user-1");

    // 5 base + 20% interview rate * 50 = 10, + 20 for an offer -> 35.
    assert.equal(result.offerProbabilityPercent, 35);
    assert.match(result.factorAnalysis, /positive momentum/);
    const windowWhere = countWheres.find((where) => where.updatedAt) as {
      userId: string;
      updatedAt: { gte: Date };
    };
    assert.equal(windowWhere.userId, "user-1");
    const windowDays = (Date.now() - windowWhere.updatedAt.gte.getTime()) / MS_PER_DAY;
    assert.ok(windowDays >= 6.9 && windowDays <= 7.1);
  });

  it("applies the stale-pipeline penalty when there are no recent updates", async () => {
    mockState({
      total: 4,
      rows: [{ status: "INTERVIEW", count: 1 }],
      recentUpdates: 0,
    });

    const result = await new AnalyticsService().predictOfferProbability("user-1");

    // 5 + 12.5 = 17.5; stale * 0.8 = 14.
    assert.equal(result.offerProbabilityPercent, 14);
    assert.match(result.factorAnalysis, /Pipeline is stalling/);
  });
});
