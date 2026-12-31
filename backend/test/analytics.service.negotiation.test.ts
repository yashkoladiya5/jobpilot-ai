import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
  count: (args: unknown) => Promise<number>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;
const originalCount = delegate.count;

afterEach(() => {
  delegate.findMany = originalFindMany;
  delegate.count = originalCount;
});

describe("AnalyticsService offer negotiation insights", () => {
  it("reports no offers without a recorded offer", async () => {
    delegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getOfferNegotiationInsights("user-1");

    assert.equal(result.hasOffers, false);
    assert.equal(result.insights, null);
    assert.match(result.message, /Keep applying/);
  });

  it("gives single-offer advice with a salary fallback", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [
        { companyName: "Acme", role: "Engineer", salaryRange: null },
        { companyName: "Beta", role: "Designer", salaryRange: "$100k" },
        { companyName: "Gamma", role: "Manager", salaryRange: "$120k" },
        { companyName: "Delta", role: "Analyst", salaryRange: "$90k" },
      ];
    };

    const service = new AnalyticsService();
    const result = await service.getOfferNegotiationInsights("user-1");

    assert.equal(result.hasOffers, true);
    assert.equal(result.totalOffers, 4);
    assert.equal(result.averageOfferValue, "$120,000");
    assert.equal(result.marketAverage, "$115,000");
    assert.equal(result.negotiationLeverage, "High");
    assert.match(result.topAdvice, /multiple offers/i);
    // Only the three most recent offers are returned, newest update first.
    assert.equal(result.recentOffers?.length, 3);
    assert.equal(result.recentOffers?.[0].salaryRange, "Not specified");
    assert.deepEqual(args?.where, { userId: "user-1", status: "OFFER" });
    assert.deepEqual(args?.orderBy, { updatedAt: "desc" });
    assert.equal(args?.take, 500);
    assert.deepEqual(args?.select, { companyName: true, role: true, salaryRange: true });
  });

  it("advises negotiating for a single offer", async () => {
    delegate.findMany = async () => [
      { companyName: "Acme", role: "Engineer", salaryRange: "$100k" },
    ];

    const service = new AnalyticsService();
    const result = await service.getOfferNegotiationInsights("user-1");

    assert.equal(result.negotiationLeverage, "Medium");
    assert.match(result.topAdvice, /Always negotiate/);
    assert.equal(result.recentOffers?.[0].salaryRange, "$100k");
  });
});

describe("AnalyticsService.getOfferNegotiationLeverage", () => {
  it("reports no leverage when there are no offers", async () => {
    delegate.findMany = async () => [];
    delegate.count = async () => 2;

    const service = new AnalyticsService();
    const result = await service.getOfferNegotiationLeverage("user-1");

    assert.equal(result.hasOffers, false);
    assert.equal(result.leverageScore, 0);
    assert.equal(result.leverageLevel, "None");
    assert.match(result.recommendation, /converting your active applications/);
  });

  it("scores a single offer with no pipeline as low leverage", async () => {
    delegate.findMany = async () => [
      { companyName: "Acme", role: "Engineer", salaryRange: "$100k" },
    ];
    delegate.count = async () => 0;

    const service = new AnalyticsService();
    const result = await service.getOfferNegotiationLeverage("user-1");

    assert.equal(result.hasOffers, true);
    assert.equal(result.offerCount, 1);
    assert.equal(result.activeInterviewCount, 0);
    assert.equal(result.leverageScore, 30);
    assert.equal(result.leverageLevel, "Low");
    assert.match(result.recommendation, /solid foundation/);
  });

  it("adds active interview leverage up to the cap", async () => {
    delegate.findMany = async () => [
      { companyName: "Acme", role: "Engineer", salaryRange: "$100k" },
    ];
    delegate.count = async () => 1;

    const service = new AnalyticsService();
    const result = await service.getOfferNegotiationLeverage("user-1");

    // 30 base + 10 for one active interview.
    assert.equal(result.leverageScore, 40);
    assert.equal(result.leverageLevel, "Medium");
    assert.match(result.recommendation, /solid foundation/);
  });

  it("caps pipeline leverage and scores multiple offers as very high", async () => {
    delegate.findMany = async () => [
      { companyName: "Acme", role: "Engineer", salaryRange: "$100k" },
      { companyName: "Beta", role: "Designer", salaryRange: "$110k" },
    ];
    delegate.count = async () => 5;

    const service = new AnalyticsService();
    const result = await service.getOfferNegotiationLeverage("user-1");

    // 30 base + 40 for multiple offers + min(30, 50) for pipeline = 100.
    assert.equal(result.leverageScore, 100);
    assert.equal(result.leverageLevel, "Very High");
    assert.match(result.recommendation, /strong negotiation power/);
  });
});
