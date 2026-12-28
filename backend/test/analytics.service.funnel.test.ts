import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";

interface Delegate {
  groupBy: (args: unknown) => Promise<unknown[]>;
  count: (args: unknown) => Promise<number>;
}

const delegate = prisma.jobApplication as unknown as Delegate;
const originalGroupBy = delegate.groupBy;
const originalCount = delegate.count;

afterEach(() => {
  delegate.groupBy = originalGroupBy;
  delegate.count = originalCount;
});

describe("AnalyticsService.getApplicationConversionFunnel", () => {
  it("returns zeroed stages for an empty pipeline", async () => {
    delegate.groupBy = async () => [];
    delegate.count = async () => 0;

    const service = new AnalyticsService();
    const result = await service.getApplicationConversionFunnel("user-1");

    assert.deepEqual(result.stages, [
      { stage: "Applied", count: 0, percentage: 0 },
      { stage: "Interview", count: 0, percentage: 0 },
      { stage: "Offer", count: 0, percentage: 0 },
    ]);
    assert.match(result.message, /Apply to jobs/);
  });

  it("counts cumulative achievements through the funnel", async () => {
    delegate.groupBy = async () => [
      { status: "APPLIED", _count: { _all: 5 } },
      { status: "INTERVIEW", _count: { _all: 2 } },
      { status: "OFFER", _count: { _all: 1 } },
    ];
    delegate.count = async () => 8;

    const service = new AnalyticsService();
    const result = await service.getApplicationConversionFunnel("user-1");

    const [applied, interview, offer] = result.stages;
    assert.deepEqual(applied, { stage: "Applied", count: 8, percentage: 100 });
    // Offers passed through interviews: 2 + 1 = 3 of 8 applied.
    assert.equal(interview.count, 3);
    assert.equal(interview.percentage, 38);
    // Offer rate is measured against the interview stage: 1 of 3.
    assert.equal(offer.count, 1);
    assert.equal(offer.percentage, 33);
    assert.equal(result.overallConversionRate, 13);
  });

  it("handles a pipeline with offers but no interview-status rows", async () => {
    delegate.groupBy = async () => [
      { status: "OFFER", _count: { _all: 2 } },
    ];
    delegate.count = async () => 4;

    const service = new AnalyticsService();
    const result = await service.getApplicationConversionFunnel("user-1");

    const [, interview, offer] = result.stages;
    // The two offers count as interviews even without INTERVIEW rows.
    assert.equal(interview.count, 2);
    assert.equal(interview.percentage, 50);
    assert.equal(offer.count, 2);
    assert.equal(offer.percentage, 100);
    assert.equal(result.overallConversionRate, 50);
  });
});