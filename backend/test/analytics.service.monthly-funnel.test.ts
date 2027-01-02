import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";
import { ApiError } from "../src/utils/ApiError";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindMany = delegate.findMany;
const originalUserFindUnique = userDelegate.findUnique;

afterEach(() => {
  delegate.findMany = originalFindMany;
  userDelegate.findUnique = originalUserFindUnique;
});

const monthKeyUtc = (year: number, monthIndex: number) => {
  // Normalize through Date.UTC so a month index below 0 (e.g. January - 1)
  // rolls into December of the previous year instead of yielding "2027-00".
  const date = new Date(Date.UTC(year, monthIndex, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
};

describe("AnalyticsService.getMonthlyFunnelTrend", () => {
  it("rejects non-integer and out-of-range month windows before querying", async () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    let queried = false;
    delegate.findMany = async () => {
      queried = true;
      return [];
    };

    const service = new AnalyticsService();
    for (const bad of [0, 25, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      await assert.rejects(
        () => service.getMonthlyFunnelTrend("user-1", bad),
        (error: unknown) => {
          assert.ok(error instanceof ApiError);
          assert.equal(error.statusCode, 400);
          return true;
        },
        `months=${String(bad)} should be rejected`,
      );
    }
    assert.equal(queried, false);
  });

  it("accepts the 24-month contract and buckets months on the UTC calendar", async () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    const now = new Date();
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth();
    const currentKey = monthKeyUtc(currentYear, currentMonth);
    const prevKey = monthKeyUtc(currentYear, currentMonth - 1);

    let args: { where?: { appliedDate?: { gte?: Date } } } | undefined;
    delegate.findMany = async (a) => {
      args = a as typeof args;
      return [
        {
          appliedDate: new Date(Date.UTC(currentYear, currentMonth, 10)),
          status: "OFFER",
        },
        {
          appliedDate: new Date(Date.UTC(currentYear, currentMonth, 11)),
          status: "APPLIED",
        },
        {
          appliedDate: new Date(Date.UTC(currentYear, currentMonth - 1, 10)),
          status: "INTERVIEW",
        },
      ];
    };

    const service = new AnalyticsService();
    const result = await service.getMonthlyFunnelTrend("user-1", 24);

    assert.equal(result.months, 24);
    assert.equal(result.trend.length, 24);
    assert.equal(result.trend[23].month, currentKey);
    assert.equal(result.trend[22].month, prevKey);
    assert.equal(result.trend[23].applied, 2);
    assert.equal(result.trend[23].offers, 1);
    assert.equal(result.trend[23].interviewRatePercent, 50);
    assert.equal(result.trend[22].applied, 1);
    assert.equal(result.trend[22].reachedInterview, 1);

    // The scan window starts at the first UTC day of the oldest bucket.
    const expectedWindowStart = Date.UTC(currentYear, currentMonth - 23, 1);
    assert.equal(args?.where?.appliedDate?.gte?.getTime(), expectedWindowStart);
  });

  it("reports direction from the two newest month buckets", async () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    const now = new Date();
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth();

    delegate.findMany = async () => [
      // Previous month: 1 of 2 reached interview (50%).
      { appliedDate: new Date(Date.UTC(currentYear, currentMonth - 1, 5)), status: "INTERVIEW" },
      { appliedDate: new Date(Date.UTC(currentYear, currentMonth - 1, 6)), status: "APPLIED" },
      // Current month: 2 of 2 offers (100%).
      { appliedDate: new Date(Date.UTC(currentYear, currentMonth, 5)), status: "OFFER" },
      { appliedDate: new Date(Date.UTC(currentYear, currentMonth, 6)), status: "OFFER" },
    ];

    const service = new AnalyticsService();
    const result = await service.getMonthlyFunnelTrend("user-1", 2);

    assert.equal(result.direction, "improving");
    assert.equal(result.trend[0].interviewRatePercent, 50);
    assert.equal(result.trend[1].interviewRatePercent, 100);
    assert.match(result.message, /improved to 100%/);
  });

  it("keeps a single-month trend flat and ignores rows without a month bucket", async () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    const now = new Date();
    delegate.findMany = async () => [
      {
        appliedDate: new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
        ),
        status: "APPLIED",
      },
      // Older than the one-month window should be ignored even if returned.
      {
        appliedDate: new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)
        ),
        status: "OFFER",
      },
    ];

    const service = new AnalyticsService();
    const result = await service.getMonthlyFunnelTrend("user-1", 1);

    assert.equal(result.trend.length, 1);
    assert.equal(result.trend[0].applied, 1);
    assert.equal(result.direction, "flat");
    assert.match(result.message, /holding at 0%/);
  });
});
