import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";

interface Delegate {
  count: (args: unknown) => Promise<number>;
  groupBy: (args: unknown) => Promise<unknown[]>;
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as Delegate;
const originalCount = delegate.count;
const originalGroupBy = delegate.groupBy;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.count = originalCount;
  delegate.groupBy = originalGroupBy;
  delegate.findMany = originalFindMany;
});

describe("AnalyticsService.getRejectionAnalytics", () => {
  it("merges case-variant roles and ranks the top rejections", async () => {
    delegate.count = async () => 9;
    delegate.groupBy = async () => [
      { role: "Engineer", _count: { _all: 3 } },
      { role: "engineer", _count: { _all: 1 } },
      { role: "Designer", _count: { _all: 5 } },
    ];
    const updatedAt = new Date("2026-06-01T00:00:00Z");
    delegate.findMany = async () => [
      { role: "Designer", companyName: "Beta", updatedAt },
      { role: "Engineer", companyName: "Acme", updatedAt },
    ];

    const service = new AnalyticsService();
    const result = await service.getRejectionAnalytics("user-1");

    assert.equal(result.totalRejections, 9);
    // Roles are merged case-insensitively and sorted by count.
    assert.deepEqual(result.topRejectedRoles, [
      { role: "designer", count: 5 },
      { role: "engineer", count: 4 },
    ]);
    assert.equal(result.recentRejections.length, 2);
    assert.deepEqual(result.recentRejections[0], {
      company: "Beta",
      role: "Designer",
      date: updatedAt,
    });
  });

  it("reports an empty ranking for a clean pipeline", async () => {
    delegate.count = async () => 0;
    delegate.groupBy = async () => [];
    delegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getRejectionAnalytics("user-1");

    assert.equal(result.totalRejections, 0);
    assert.deepEqual(result.topRejectedRoles, []);
    assert.deepEqual(result.recentRejections, []);
  });
});

describe("AnalyticsService.getInterviewSuccessRate", () => {
  it("returns zeros when no interviews took place", async () => {
    delegate.groupBy = async () => [];
    delegate.count = async () => 0;

    const service = new AnalyticsService();
    const result = await service.getInterviewSuccessRate("user-1");

    assert.equal(result.totalInterviews, 0);
    assert.equal(result.successRate, 0);
    assert.match(result.message, /No interview data/);
  });

  it("measures the rate against resolved interviews only", async () => {
    delegate.groupBy = async () => [
      { status: "OFFER", _count: { _all: 2 } },
      { status: "REJECTED", _count: { _all: 6 } },
      { status: "INTERVIEW", _count: { _all: 4 } },
    ];
    delegate.count = async () => 12;

    const service = new AnalyticsService();
    const result = await service.getInterviewSuccessRate("user-1");

    assert.equal(result.totalInterviews, 12);
    assert.equal(result.activeInterviews, 4);
    assert.equal(result.resolvedInterviews, 8);
    assert.equal(result.offers, 2);
    assert.equal(result.rejections, 6);
    // 2 offers out of 8 resolved = 25%.
    assert.equal(result.successRate, "25%");
    assert.match(result.message, /Keep practicing/);
  });

  it("celebrates a high conversion rate", async () => {
    delegate.groupBy = async () => [
      { status: "OFFER", _count: { _all: 5 } },
      { status: "REJECTED", _count: { _all: 3 } },
    ];
    delegate.count = async () => 8;

    const service = new AnalyticsService();
    const result = await service.getInterviewSuccessRate("user-1");

    // 5 offers out of 8 resolved = 63%.
    assert.equal(result.successRate, "63%");
    assert.match(result.message, /Excellent/);
  });
});