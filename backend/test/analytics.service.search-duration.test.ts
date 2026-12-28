import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";
import { MS_PER_DAY } from "../src/utils/dates";

interface JobDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindFirst = delegate.findFirst;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.findMany = originalFindMany;
});

describe("AnalyticsService.getJobSearchDuration", () => {
  it("reports no data when the user has no applications", async () => {
    delegate.findFirst = async () => null;
    delegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getJobSearchDuration("user-1");

    assert.equal(result.hasData, false);
    assert.equal(result.searchDurationDays, 0);
    assert.equal(result.averageTimeToOffer, 0);
    assert.match(result.message, /No applications/);
  });

  it("averages the time from applying to each offer", async () => {
    const now = Date.now();
    delegate.findFirst = async () => ({
      appliedDate: new Date(now - 30 * MS_PER_DAY),
    });
    delegate.findMany = async () => [
      {
        appliedDate: new Date(now - 40 * MS_PER_DAY),
        updatedAt: new Date(now - 30 * MS_PER_DAY),
      },
      {
        appliedDate: new Date(now - 20 * MS_PER_DAY),
        updatedAt: new Date(now - 10 * MS_PER_DAY),
      },
    ];

    const service = new AnalyticsService();
    const result = await service.getJobSearchDuration("user-1");

    assert.equal(result.hasData, true);
    assert.equal(result.offersReceived, 2);
    // Both offers took exactly 10 days from applied to updated.
    assert.equal(result.averageTimeToOffer, 10);
    // The search span is about 30 days (allow for millisecond drift).
    assert.ok(result.searchDurationDays >= 29);
    assert.ok(result.searchDurationDays <= 31);
    assert.match(result.message, /average of 10 days/);
  });

  it("keeps pushing the user when there are no offers yet", async () => {
    const now = Date.now();
    delegate.findFirst = async () => ({
      appliedDate: new Date(now - 5 * MS_PER_DAY),
    });
    delegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getJobSearchDuration("user-1");

    assert.equal(result.hasData, true);
    assert.equal(result.offersReceived, 0);
    assert.equal(result.averageTimeToOffer, 0);
    assert.match(result.message, /Keep pushing/);
  });
});