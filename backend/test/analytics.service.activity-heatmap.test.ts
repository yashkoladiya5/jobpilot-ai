import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.findMany = originalFindMany;
});

describe("AnalyticsService.getApplicationActivityHeatmap", () => {
  it("keeps a zero count and empty-state insight for an empty account", async () => {
    delegate.findMany = async () => [];

    const result = await new AnalyticsService().getApplicationActivityHeatmap("user-1");

    assert.equal(result.totalCount, 0);
    assert.equal(result.peakDay, "Sunday");
    assert.equal(result.peakDaySubmissions, 0);
    assert.equal(result.insight, "No applications recorded yet.");
    assert.equal(Object.values(result.distribution).reduce((sum, count) => sum + count, 0), 0);
  });

  it("counts every weekday and selects the busiest submission day", async () => {
    // Local-time constructors avoid drift: each date is that weekday locally.
    delegate.findMany = async () => [
      { appliedDate: new Date(2026, 0, 5), status: "APPLIED" }, // Monday
      { appliedDate: new Date(2026, 0, 6), status: "APPLIED" }, // Tuesday
      { appliedDate: new Date(2026, 0, 6), status: "INTERVIEW" },
      { appliedDate: new Date(2026, 0, 7), status: "APPLIED" }, // Wednesday
      { appliedDate: new Date(2026, 0, 10), status: "OFFER" }, // Saturday
      { appliedDate: new Date(2026, 0, 11), status: "APPLIED" }, // Sunday
    ];

    const result = await new AnalyticsService().getApplicationActivityHeatmap("user-1");

    assert.equal(result.totalCount, 6);
    assert.equal(result.distribution.Monday, 1);
    assert.equal(result.distribution.Tuesday, 2);
    assert.equal(result.distribution.Wednesday, 1);
    assert.equal(result.distribution.Thursday, 0);
    assert.equal(result.distribution.Friday, 0);
    assert.equal(result.distribution.Saturday, 1);
    assert.equal(result.distribution.Sunday, 1);
    assert.equal(result.peakDay, "Tuesday");
    assert.equal(result.peakDaySubmissions, 2);
    assert.match(result.insight, /Tuesday \(2 applications\)/);
  });
});
