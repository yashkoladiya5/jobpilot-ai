import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";
import { MS_PER_DAY } from "../src/utils/dates";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
  count: (args: unknown) => Promise<number>;
  groupBy: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;
const originalCount = delegate.count;
const originalGroupBy = delegate.groupBy;
const originalRandom = Math.random;

afterEach(() => {
  delegate.findMany = originalFindMany;
  delegate.count = originalCount;
  delegate.groupBy = originalGroupBy;
  Math.random = originalRandom;
});

const daysAgoDate = (days: number) => new Date(Date.now() - days * MS_PER_DAY);

describe("AnalyticsService.getOfferPredictor", () => {
  it("reports no predictor without active interviews", async () => {
    delegate.count = async () => 0;
    delegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getOfferPredictor("user-1");

    assert.equal(result.hasActiveInterviews, false);
    assert.equal(result.predictor, null);
    assert.match(result.message, /Keep applying/);
  });

  it("scores probability from interview volume and bounds prospect odds", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.count = async () => 2;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [
        { companyName: "Acme", role: "Engineer" },
        { companyName: "Beta", role: "Designer" },
      ];
    };
    Math.random = () => 0.5;

    const service = new AnalyticsService();
    const result = await service.getOfferPredictor("user-1");

    assert.equal(result.hasActiveInterviews, true);
    assert.equal(result.activeInterviewCount, 2);
    // 20 base + 5 for the second active interview.
    assert.equal(result.offerProbability, 25);
    assert.equal(result.topProspects?.length, 2);
    assert.equal(result.topProspects?.[0].probability, 30);
    assert.match(result.insight, /estimated 25%/);
    assert.deepEqual(args?.orderBy, { updatedAt: "desc" });
    assert.equal(args?.take, 3);
  });
});

describe("AnalyticsService.getNetworkingROI", () => {
  it("has no data for an empty pipeline", async () => {
    delegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getNetworkingROI("user-1");

    assert.equal(result.hasData, false);
    assert.match(result.message ?? "", /No applications/);
  });

  it("compares positional referral and cold interview rates", async () => {
    const rows = [
      { status: "INTERVIEW" },
      { status: "INTERVIEW" },
      { status: "APPLIED" },
      { status: "APPLIED" },
      { status: "APPLIED" },
      { status: "APPLIED" },
      { status: "APPLIED" },
      { status: "APPLIED" },
    ];
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return rows;
    };

    const service = new AnalyticsService();
    const result = await service.getNetworkingROI("user-1");

    assert.equal(args?.take, 500);
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(result.hasData, true);
    assert.equal(result.totalReferred, 2);
    assert.equal(result.totalCold, 6);
    // Referred: 1 of 2 -> 50%. Cold: 1 of 6 -> 17%. Ratio 50/17 = 2.9.
    assert.equal(result.referredInterviewRate, "50%");
    assert.equal(result.coldInterviewRate, "17%");
    assert.equal(result.roiMultiplier, "2.9x");
    assert.match(result.insight, /2\.9x more likely/);
  });

  it("falls back to the mock rates when neither group has an interview", async () => {
    delegate.findMany = async () =>
      Array.from({ length: 8 }, () => ({ status: "APPLIED" }));

    const service = new AnalyticsService();
    const result = await service.getNetworkingROI("user-1");

    assert.equal(result.referredInterviewRate, "35%");
    assert.equal(result.coldInterviewRate, "10%");
    assert.equal(result.roiMultiplier, "3.5x");
  });
});

describe("AnalyticsService.getJobSearchEffectiveness", () => {
  const runWith = async (state: {
    total: number;
    rows: Array<{ status: string; count: number }>;
  }) => {
    delegate.count = async () => state.total;
    delegate.groupBy = async () =>
      state.rows.map((row) => ({
        status: row.status,
        _count: { _all: row.count },
      }));
    const service = new AnalyticsService();
    return service.getJobSearchEffectiveness("user-1");
  };

  it("requires data for an empty pipeline", async () => {
    const result = await runWith({ total: 0, rows: [] });
    assert.equal(result.score, 0);
    assert.equal(result.rating, "Needs Data");
  });

  it("scores excellent, good, average and weak pipelines", async () => {
    const excellent = await runWith({
      total: 25,
      rows: [
        { status: "INTERVIEW", count: 15 },
        { status: "OFFER", count: 10 },
      ],
    });
    // 100% interview * 0.7 + 40% offer * 0.3 = 82, then +5 volume bonus.
    assert.equal(excellent.score, 87);
    assert.equal(excellent.rating, "Excellent");
    assert.equal(excellent.metrics?.interviewConversionRate, "100%");
    assert.equal(excellent.metrics?.offerConversionRate, "40%");
    assert.match(excellent.message, /working well/);

    const good = await runWith({
      total: 10,
      rows: [
        { status: "INTERVIEW", count: 8 },
        { status: "OFFER", count: 1 },
      ],
    });
    assert.equal(good.score, 66);
    assert.equal(good.rating, "Good");
    assert.equal(good.metrics?.interviewConversionRate, "90%");
    assert.equal(good.metrics?.offerConversionRate, "11%");

    const average = await runWith({
      total: 10,
      rows: [
        { status: "INTERVIEW", count: 4 },
        { status: "OFFER", count: 1 },
      ],
    });
    assert.equal(average.score, 41);
    assert.equal(average.rating, "Average");

    const weak = await runWith({
      total: 10,
      rows: [{ status: "APPLIED", count: 10 }],
    });
    assert.equal(weak.score, 0);
    assert.equal(weak.rating, "Needs Improvement");
    assert.match(weak.message, /optimizing your resume/);
  });
});

describe("AnalyticsService.getApplicationGhostingPredictor", () => {
  it("returns an empty prediction for an inactive pipeline", async () => {
    delegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getApplicationGhostingPredictor("user-1");

    assert.equal(result.ghostedCount, 0);
    assert.deepEqual(result.ghostedApplications, []);
    assert.match(result.insight, /active applications to analyze/);
  });

  it("ranks ghosted applications by probability and applies thresholds", async () => {
    delegate.findMany = async () => [
      { id: "applied-34", companyName: "Acme", role: "Engineer", status: "APPLIED", updatedAt: daysAgoDate(34) },
      { id: "interview-19", companyName: "Beta", role: "Designer", status: "INTERVIEW", updatedAt: daysAgoDate(19) },
      { id: "applied-33", companyName: "Gamma", role: "Analyst", status: "APPLIED", updatedAt: daysAgoDate(33) },
      { id: "interview-14", companyName: "Delta", role: "Manager", status: "INTERVIEW", updatedAt: daysAgoDate(14) },
      { id: "fresh", companyName: "Echo", role: "Intern", status: "APPLIED", updatedAt: daysAgoDate(0) },
    ];

    const service = new AnalyticsService();
    const result = await service.getApplicationGhostingPredictor("user-1");

    assert.equal(result.ghostedCount, 2);
    assert.deepEqual(
      result.ghostedApplications.map((entry) => [entry.id, entry.probability]),
      [
        ["applied-34", "76%"],
        ["interview-19", "75%"],
      ],
    );
    assert.match(result.ghostedApplications[0].reason, /34 days since you applied/);
    assert.match(result.insight, /ghosted on 2 applications/);
  });

  it("caps ghosting probability at 95% and praises a clean pipeline", async () => {
    delegate.findMany = async () => [
      { id: "old", companyName: "Acme", role: "Engineer", status: "APPLIED", updatedAt: daysAgoDate(120) },
    ];
    const service = new AnalyticsService();
    const capped = await service.getApplicationGhostingPredictor("user-1");
    assert.equal(capped.ghostedApplications[0].probability, "95%");

    delegate.findMany = async () => [
      { id: "fresh", companyName: "Acme", role: "Engineer", status: "APPLIED", updatedAt: daysAgoDate(1) },
    ];
    const clean = await service.getApplicationGhostingPredictor("user-1");
    assert.equal(clean.ghostedCount, 0);
    assert.match(clean.insight, /None of your active applications/);
  });
});

describe("AnalyticsService.getApplicationChannelEffectiveness", () => {
  it("returns no data without applications", async () => {
    delegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getApplicationChannelEffectiveness("user-1");

    assert.equal(result.hasData, false);
    assert.equal(result.message, "No data available.");
  });

  it("classifies referral, recruiter and cold channels with rates", async () => {
    delegate.findMany = async () => [
      { status: "INTERVIEW", notes: "Referred by a friend" },
      { status: "OFFER", notes: "Recruiter reached out" },
      { status: "INTERVIEW", notes: "Sourced through recruiter" },
      { status: "APPLIED", notes: null },
      { status: "OFFER", notes: "cold application" },
    ];

    const service = new AnalyticsService();
    const result = await service.getApplicationChannelEffectiveness("user-1");

    assert.equal(result.hasData, true);
    const byChannel = new Map(result.data?.map((entry) => [entry.channel, entry]));
    assert.deepEqual(byChannel.get("Referral"), {
      channel: "Referral",
      total: 1,
      interviewRate: 100,
      offerRate: 0,
    });
    assert.deepEqual(byChannel.get("Recruiter Reached Out"), {
      channel: "Recruiter Reached Out",
      total: 2,
      interviewRate: 50,
      offerRate: 50,
    });
    assert.deepEqual(byChannel.get("Cold Application"), {
      channel: "Cold Application",
      total: 2,
      interviewRate: 0,
      offerRate: 50,
    });
  });
});
