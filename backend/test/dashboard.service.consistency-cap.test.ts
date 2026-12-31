import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";
import { MS_PER_DAY } from "../src/utils/dates";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.findMany = originalFindMany;
});

const todayUtcNoon = (() => {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12);
})();
const dayNoon = (daysAgo: number) => new Date(todayUtcNoon - daysAgo * MS_PER_DAY);

describe("DashboardService.getConsistencyTracker scoring bounds", () => {
  it("caps the consistency percentage at 100 when the 30-day window touches 31 dates", async () => {
    // A rolling 30*24h window can include 31 distinct UTC calendar dates.
    delegate.findMany = async () =>
      Array.from({ length: 31 }, (_, day) => ({ createdAt: dayNoon(day) }));

    const service = new DashboardService();
    const result = await service.getConsistencyTracker("user-1");

    assert.equal(result.activeDaysLast30, 31);
    assert.equal(result.consistencyScore, 100);
    assert.match(result.message, /extremely consistent/i);
  });

  it("reaches exactly 100 for thirty consecutive active days", async () => {
    delegate.findMany = async () =>
      Array.from({ length: 30 }, (_, day) => ({ createdAt: dayNoon(day) }));

    const service = new DashboardService();
    const result = await service.getConsistencyTracker("user-1");

    assert.equal(result.activeDaysLast30, 30);
    assert.equal(result.consistencyScore, 100);
    assert.equal(result.currentStreak, 30);
  });
});
