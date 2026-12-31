import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";

interface JobDelegate {
  groupBy: (args: unknown) => Promise<unknown[]>;
  count: (args: unknown) => Promise<number>;
  findFirst: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalGroupBy = delegate.groupBy;
const originalCount = delegate.count;
const originalFindFirst = delegate.findFirst;

afterEach(() => {
  delegate.groupBy = originalGroupBy;
  delegate.count = originalCount;
  delegate.findFirst = originalFindFirst;
});

describe("DashboardService.getWeeklySnapshot edge cases", () => {
  it("reports no change when both weeks have zero applications", async () => {
    delegate.groupBy = async () => [];
    delegate.count = async () => 0;
    delegate.findFirst = async () => null;

    const service = new DashboardService();
    const result = await service.getWeeklySnapshot("user-1");

    assert.equal(result.applicationsSubmitted, 0);
    // A zero baseline is not evidence of +100% growth when this week is empty too.
    assert.equal(result.comparisonToLastWeek, "0%");
    assert.equal(result.interviewsScheduled, 0);
    assert.equal(result.offersReceived, 0);
    assert.equal(result.topCompanyThisWeek, "None yet");
  });

  it("reports a full drop when last week had applications and this week has none", async () => {
    delegate.groupBy = async () => [];
    delegate.count = async () => 4;
    delegate.findFirst = async () => null;

    const service = new DashboardService();
    const result = await service.getWeeklySnapshot("user-1");

    assert.equal(result.applicationsSubmitted, 0);
    assert.equal(result.comparisonToLastWeek, "-100%");
  });

  it("queries the two adjacent weekly windows and the newest company deterministically", async () => {
    const groupByArgs: unknown[] = [];
    const countArgs: Record<string, unknown>[] = [];
    let findFirstArgs: Record<string, unknown> | undefined;

    delegate.groupBy = async (args) => {
      groupByArgs.push(args);
      return [{ status: "APPLIED", _count: { _all: 2 } }];
    };
    delegate.count = async (args) => {
      const where = (args as { where: Record<string, unknown> }).where;
      countArgs.push(where);
      return 5;
    };
    delegate.findFirst = async (args) => {
      findFirstArgs = args as Record<string, unknown>;
      return null;
    };

    const service = new DashboardService();
    await service.getWeeklySnapshot("user-1");

    const grouped = groupByArgs[0] as {
      by: string[];
      where: { userId: string; createdAt: { gte: Date } };
      _count: { _all: boolean };
    };
    assert.deepEqual(grouped.by, ["status"]);
    assert.deepEqual(grouped._count, { _all: true });
    assert.equal(grouped.where.userId, "user-1");
    assert.ok(grouped.where.createdAt.gte instanceof Date);

    // The comparison count covers the previous week only: gte two weeks ago, lt one week ago.
    const comparisonWhere = countArgs[0].createdAt as { gte: Date; lt: Date };
    assert.ok(comparisonWhere.gte < comparisonWhere.lt);
    const spanDays = (comparisonWhere.lt.getTime() - comparisonWhere.gte.getTime()) / (24 * 60 * 60 * 1000);
    assert.ok(spanDays >= 6.9 && spanDays <= 7.1);
    assert.equal(comparisonWhere.lt.getTime(), grouped.where.createdAt.gte.getTime());

    assert.deepEqual(findFirstArgs?.orderBy, { createdAt: "desc" });
    assert.deepEqual(findFirstArgs?.select, { companyName: true });
  });
});
