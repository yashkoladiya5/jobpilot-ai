import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  count: (args: unknown) => Promise<number>;
  groupBy: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as Delegate;
const originalCount = delegate.count;
const originalGroupBy = delegate.groupBy;

afterEach(() => {
  delegate.count = originalCount;
  delegate.groupBy = originalGroupBy;
});

describe("AnalyticsService.getCustomDateRangeStats", () => {
  it("rejects a reversed range before querying", async () => {
    let queried = false;
    delegate.count = async () => {
      queried = true;
      return 0;
    };

    const service = new AnalyticsService();
    await assert.rejects(
      () =>
        service.getCustomDateRangeStats(
          "user-1",
          new Date("2026-06-01T00:00:00Z"),
          new Date("2026-01-01T00:00:00Z"),
        ),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 400);
        return true;
      },
    );
    assert.equal(queried, false);
  });

  it("rejects invalid dates before querying", async () => {
    let queried = false;
    delegate.count = async () => {
      queried = true;
      return 0;
    };
    delegate.groupBy = async () => [];

    const service = new AnalyticsService();
    for (const [start, end] of [
      [new Date("invalid"), new Date("2026-01-01T00:00:00Z")],
      [new Date("2026-01-01T00:00:00Z"), new Date(Number.NaN)],
    ]) {
      await assert.rejects(
        () => service.getCustomDateRangeStats("user-1", start, end),
        (error: unknown) => {
          assert.ok(error instanceof ApiError);
          assert.equal(error.statusCode, 400);
          return true;
        },
      );
    }
    assert.equal(queried, false);
  });

  it("maps the grouped statuses and the window counters", async () => {
    const countArgs: Record<string, unknown>[] = [];
    delegate.count = async (a) => {
      const args = a as { where: Record<string, unknown> };
      countArgs.push(args.where);
      // The status filter is the raw enum value, not a filter object.
      const status = args.where.status;
      if (status === "INTERVIEW") return 3;
      if (status === "OFFER") return 1;
      return 10;
    };
    delegate.groupBy = async () => [
      { status: "APPLIED", _count: { status: 6 } },
      { status: "OFFER", _count: { status: 1 } },
    ];

    const service = new AnalyticsService();
    const start = new Date("2026-01-01T00:00:00Z");
    const end = new Date("2026-06-01T00:00:00Z");
    const result = await service.getCustomDateRangeStats("user-1", start, end);

    assert.equal(result.totalApplications, 10);
    assert.equal(result.interviewsScheduled, 3);
    assert.equal(result.offersReceived, 1);
    assert.deepEqual(result.byStatus, [
      { status: "APPLIED", count: 6 },
      { status: "OFFER", count: 1 },
    ]);
    assert.equal(result.dateRange.start, start);
    assert.equal(result.dateRange.end, end);

    // Every query is scoped to the user and the requested window.
    assert.equal(countArgs.length, 3);
    for (const where of countArgs) {
      assert.equal(where.userId, "user-1");
      const window = where.appliedDate as { gte: Date; lte: Date };
      assert.equal(window.gte, start);
      assert.equal(window.lte, end);
    }
  });
});