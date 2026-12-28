import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AnalyticsService } from "../src/services/analytics.service";

interface Delegate {
  findMany: (args: unknown) => Promise<unknown[]>;
  count: (args: unknown) => Promise<number>;
}

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.jobApplication as unknown as Delegate;
const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindMany = delegate.findMany;
const originalCount = delegate.count;
const originalUserFindUnique = userDelegate.findUnique;

afterEach(() => {
  delegate.findMany = originalFindMany;
  delegate.count = originalCount;
  userDelegate.findUnique = originalUserFindUnique;
});

const captureArgs = (rows: unknown[]) => {
  let args: Record<string, unknown> | undefined;
  delegate.findMany = async (a) => {
    args = a as Record<string, unknown>;
    return rows;
  };
  return () => args;
};

describe("AnalyticsService bounded scans", () => {
  it("bounds the pipeline analytics scan to the newest 1000", async () => {
    const getArgs = captureArgs([
      {
        status: "APPLIED",
        companyName: "Acme",
        appliedDate: new Date("2026-01-01T00:00:00Z"),
        updatedAt: new Date("2026-01-02T00:00:00Z"),
        role: "Engineer",
      },
    ]);

    const service = new AnalyticsService();
    const result = await service.getPipelineAnalytics("user-1");

    const args = getArgs();
    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(result.totalApplications, 1);
  });

  it("bounds the job source analytics scan", async () => {
    const getArgs = captureArgs([
      { jobUrl: "https://linkedin.com/jobs/1", status: "APPLIED" },
    ]);

    const service = new AnalyticsService();
    const result = await service.getJobSourceAnalytics("user-1");

    const args = getArgs();
    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(result.length, 1);
    assert.equal(result[0].source, "LinkedIn");
    assert.equal(result[0].totalApplications, 1);
  });

  it("bounds the ghosting predictor scan to active applications", async () => {
    const stale = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
    const getArgs = captureArgs([
      {
        id: "job-1",
        companyName: "Acme",
        role: "Engineer",
        status: "APPLIED",
        updatedAt: stale,
      },
    ]);

    const service = new AnalyticsService();
    const result = await service.getApplicationGhostingPredictor("user-1");

    const args = getArgs();
    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(result.ghostedCount, 1);
    assert.equal(result.ghostedApplications[0].id, "job-1");
  });

  it("bounds the channel effectiveness scan that reads the notes column", async () => {
    const getArgs = captureArgs([
      { status: "APPLIED", notes: "Referred by a friend" },
    ]);

    const service = new AnalyticsService();
    const result = await service.getApplicationChannelEffectiveness("user-1");

    const args = getArgs();
    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.deepEqual(args?.select, { status: true, notes: true });
    assert.equal(result.hasData, true);
  });

  it("keeps the status total exact while bounding the row fetch", async () => {
    delegate.count = async () => 42;
    const getArgs = captureArgs([]);

    const service = new AnalyticsService();
    const result = await service.getOfferAnalytics("user-1");

    const args = getArgs();
    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.orderBy, { updatedAt: "desc" });
    // The headline total comes from the count query, not the capped rows.
    assert.equal(result.totalOffers, 42);
    assert.deepEqual(result.offerCompanies, []);
  });

  it("bounds the streak report scan and re-sorts dates in memory", async () => {
    const getArgs = captureArgs([
      { appliedDate: new Date("2026-01-02T00:00:00Z") },
      { appliedDate: new Date("2026-01-01T00:00:00Z") },
    ]);

    const service = new AnalyticsService();
    const result = await service.getApplicationStreakReport("user-1");

    const args = getArgs();
    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.orderBy, { appliedDate: "desc" });
    assert.deepEqual(args?.select, { appliedDate: true });
    assert.equal(result.totalApplications, 2);
    assert.equal(result.distinctApplicationDays, 2);
  });

  it("bounds the stage velocity and response benchmark scans", async () => {
    const getArgs = captureArgs([]);

    const service = new AnalyticsService();
    await service.getStageVelocityBreakdown("user-1");
    let args = getArgs();
    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });

    await service.getResponseTimeBenchmark("user-1");
    args = getArgs();
    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
  });

  it("bounds the health scorecard scan that reads the notes column", async () => {
    // The scorecard verifies the user first.
    userDelegate.findUnique = async () => ({ id: "user-1" });
    const getArgs = captureArgs([]);

    const service = new AnalyticsService();
    const result = await service.getApplicationHealthScorecard("user-1");

    const args = getArgs();
    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.deepEqual(args?.select, {
      status: true,
      salaryRange: true,
      jobUrl: true,
      notes: true,
    });
    assert.ok(result);
  });

  it("bounds the activity heatmap scan", async () => {
    // Local-time constructor: the heatmap reads getDay(), which is
    // timezone-sensitive, and Jan 5 2026 is a Monday in every zone.
    const getArgs = captureArgs([
      { appliedDate: new Date(2026, 0, 5), status: "APPLIED" },
    ]);

    const service = new AnalyticsService();
    const result = await service.getApplicationActivityHeatmap("user-1");

    const args = getArgs();
    assert.equal(args?.take, 1000);
    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.deepEqual(args?.select, { appliedDate: true, status: true });
    assert.equal(result.totalCount, 1);
    assert.equal(result.distribution["Monday"], 1);
  });
});