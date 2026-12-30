import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";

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

describe("AnalyticsService.getResponseTimeBenchmark", () => {
  it("uses the populated response shape when there are no decided applications", async () => {
    delegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getResponseTimeBenchmark("user-1");

    assert.equal(result.decidedApplications, 0);
    assert.equal(result.medianResponseDays, null);
    assert.deepEqual(result.fastestDecisions, []);
    assert.deepEqual(result.buckets, {
      under3Days: 0,
      threeToTenDays: 0,
      overTenDays: 0,
    });
    assert.match(result.message, /No decided applications/);
  });

  it("buckets decision durations, computes the median and fastest rows", async () => {
    const applied = new Date("2026-01-01T00:00:00Z");
    delegate.findMany = async () => [
      // 21 days -> overTenDays
      {
        companyName: "SlowCo",
        status: "REJECTED",
        appliedDate: applied,
        updatedAt: new Date("2026-01-22T00:00:00Z"),
      },
      // 1 day -> under3Days
      {
        companyName: "FastCo",
        status: "INTERVIEW",
        appliedDate: applied,
        updatedAt: new Date("2026-01-02T00:00:00Z"),
      },
      // 5 days -> threeToTenDays
      {
        companyName: "MidCo",
        status: "OFFER",
        appliedDate: applied,
        updatedAt: new Date("2026-01-06T00:00:00Z"),
      },
    ];

    const service = new AnalyticsService();
    const result = await service.getResponseTimeBenchmark("user-1");

    assert.equal(result.decidedApplications, 3);
    assert.equal(result.medianResponseDays, 5);
    assert.deepEqual(result.buckets, {
      under3Days: 1,
      threeToTenDays: 1,
      overTenDays: 1,
    });
    assert.deepEqual(
      result.fastestDecisions.map((entry) => [entry.company, entry.days, entry.status]),
      [
        ["FastCo", 1, "INTERVIEW"],
        ["MidCo", 5, "OFFER"],
        ["SlowCo", 21, "REJECTED"],
      ],
    );
    assert.match(result.message, /within 5 days/);
  });
});

describe("AnalyticsService.getApplicationHealthScorecard", () => {
  it("keeps the same metric keys in the empty and populated branches", async () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    delegate.findMany = async () => [];

    const service = new AnalyticsService();
    const result = await service.getApplicationHealthScorecard("user-1");

    assert.equal(result.healthScore, 0);
    assert.equal(result.healthGrade, "Needs Initialization");
    assert.deepEqual(result.metrics, {
      totalApplications: 0,
      documentationCompleteness: 0,
      responseRatePercent: 0,
      activeApplicationSharePercent: 0,
    });
  });

  it("derives health score, grade and recommendations from documented outcomes", async () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    delegate.findMany = async () => [
      {
        status: "OFFER",
        salaryRange: "$120k",
        jobUrl: "https://example.com/job",
        notes: "Met the team",
      },
      { status: "APPLIED", salaryRange: null, jobUrl: null, notes: null },
      { status: "REJECTED", salaryRange: null, jobUrl: null, notes: null },
      { status: "SAVED", salaryRange: null, jobUrl: null, notes: "" },
    ];

    const service = new AnalyticsService();
    const result = await service.getApplicationHealthScorecard("user-1");

    // 1/4 documented, 1/4 interview-or-offer, 1/4 active -> 25 each, 25 overall.
    assert.equal(result.metrics.totalApplications, 4);
    assert.equal(result.metrics.documentationCompleteness, 25);
    assert.equal(result.metrics.responseRatePercent, 25);
    assert.equal(result.metrics.activeApplicationSharePercent, 25);
    assert.equal(result.healthScore, 25);
    assert.equal(result.healthGrade, "Needs Attention");
    assert.equal(result.recommendations.length, 2);
    assert.match(result.recommendations.join(" "), /salary benchmarks/);
  });

  it("praises a fully documented active pipeline with an excellent grade", async () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
    delegate.findMany = async () => [
      {
        status: "INTERVIEW",
        salaryRange: "$150k",
        jobUrl: "https://example.com/a",
        notes: "Next round",
      },
      {
        status: "APPLIED",
        salaryRange: "$140k",
        jobUrl: "https://example.com/b",
        notes: "Referred",
      },
    ];

    const service = new AnalyticsService();
    const result = await service.getApplicationHealthScorecard("user-1");

    // 100 documentation, 50 response (only the interview counts as a response
    // outcome), 100 active -> 30 + 20 + 30 = 80.
    assert.equal(result.healthScore, 80);
    assert.equal(result.healthGrade, "Excellent");
    assert.match(result.recommendations[0], /great standing/);
  });
});
