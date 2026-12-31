import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";
import { addUtcDays, dateKey, startOfWeekUtc } from "../src/utils/dates";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.findMany = originalFindMany;
});

describe("AnalyticsService.getTimelineData", () => {
  it("returns exactly 12 Monday UTC week buckets and ignores rows outside the window", async () => {
    const currentWeekStart = startOfWeekUtc(new Date());
    const earliestWeekStart = addUtcDays(currentWeekStart, -77);
    let args: Record<string, unknown> | undefined;

    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [
        // Sunday immediately before the rendered window: must not add a 13th week.
        { createdAt: addUtcDays(earliestWeekStart, -1), status: "APPLIED" },
        // Two rows in the current UTC week.
        { createdAt: addUtcDays(currentWeekStart, 1), status: "INTERVIEW" },
        { createdAt: addUtcDays(currentWeekStart, 2), status: "APPLIED" },
        // Future-dated row: must not create a phantom bucket after this week.
        { createdAt: addUtcDays(currentWeekStart, 21), status: "OFFER" },
      ];
    };

    const service = new AnalyticsService();
    const timeline = await service.getTimelineData("user-1");

    assert.equal(timeline.length, 12);
    for (const entry of timeline) {
      assert.equal(new Date(`${entry.week}T00:00:00.000Z`).getUTCDay(), 1);
    }
    assert.equal(timeline[0].week, dateKey(earliestWeekStart));
    assert.equal(timeline[11].week, dateKey(currentWeekStart));

    const current = timeline[11];
    assert.equal(current.count, 2);
    assert.deepEqual(current.statuses, { INTERVIEW: 1, APPLIED: 1 });

    // Earlier and future rows never leak into any bucket.
    assert.equal(
      timeline.reduce((sum, entry) => sum + entry.count, 0),
      2,
    );

    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.select, { createdAt: true, status: true });
    const where = args?.where as { userId: string; createdAt: { gte: Date } };
    assert.equal(where.userId, "user-1");
    assert.equal(where.createdAt.gte.getTime(), earliestWeekStart.getTime());
  });

  it("fills empty weeks with zero counts and aggregations across weeks", async () => {
    const currentWeekStart = startOfWeekUtc(new Date());
    const previousWeekStart = addUtcDays(currentWeekStart, -7);
    delegate.findMany = async () => [
      { createdAt: addUtcDays(previousWeekStart, 0), status: "OFFER" },
      { createdAt: addUtcDays(previousWeekStart, 3), status: "OFFER" },
      { createdAt: addUtcDays(currentWeekStart, 0), status: "REJECTED" },
    ];

    const service = new AnalyticsService();
    const timeline = await service.getTimelineData("user-1");

    assert.equal(timeline.length, 12);
    assert.equal(timeline[10].week, dateKey(previousWeekStart));
    assert.equal(timeline[10].count, 2);
    assert.deepEqual(timeline[10].statuses, { OFFER: 2 });
    assert.equal(timeline[11].count, 1);
    assert.deepEqual(timeline[11].statuses, { REJECTED: 1 });
    // Weeks without applications are still present with empty status maps.
    assert.equal(timeline[0].count, 0);
    assert.deepEqual(timeline[0].statuses, {});
  });
});
