import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";

interface JobDelegate {
  groupBy: (args: unknown) => Promise<unknown[]>;
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalGroupBy = delegate.groupBy;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.groupBy = originalGroupBy;
  delegate.findMany = originalFindMany;
});

describe("DashboardService.getApplicationFlowFunnel", () => {
  it("counts cumulative stages from the grouped statuses", async () => {
    delegate.groupBy = async () => [
      { status: "SAVED", _count: { _all: 2 } },
      { status: "APPLIED", _count: { _all: 3 } },
      { status: "INTERVIEW", _count: { _all: 2 } },
      { status: "OFFER", _count: { _all: 1 } },
    ];

    const service = new DashboardService();
    const result = await service.getApplicationFlowFunnel("user-1");

    assert.equal(result.hasData, true);
    assert.equal(result.totalApplications, 8);

    const [applied, interviewing, offers] = result.funnel;
    // Saved rows never started the funnel: 8 - 2 = 6 applied.
    assert.deepEqual(applied, { stage: "Applied", count: 6, conversionRate: "100%" });
    // Offers count as interviews: 2 + 1 = 3, which is 50% of applied.
    assert.equal(interviewing.count, 3);
    assert.equal(interviewing.conversionRate, "50%");
    // Offers are 33% of the interview stage.
    assert.equal(offers.count, 1);
    assert.equal(offers.conversionRate, "33%");
  });

  it("reports no data for an empty pipeline", async () => {
    delegate.groupBy = async () => [];

    const service = new DashboardService();
    const result = await service.getApplicationFlowFunnel("user-1");

    assert.equal(result.hasData, false);
    assert.deepEqual(result.funnel, []);
    assert.match(result.message, /No applications/);
  });

  it("guards against a zero applied stage", async () => {
    // Only saved rows: nothing actually entered the pipeline.
    delegate.groupBy = async () => [{ status: "SAVED", _count: { _all: 4 } }];

    const service = new DashboardService();
    const result = await service.getApplicationFlowFunnel("user-1");

    const [applied, interviewing] = result.funnel;
    assert.equal(applied.count, 0);
    assert.equal(interviewing.conversionRate, "0%");
  });
});

describe("DashboardService.getUpcomingDeadlines", () => {
  it("assigns tasks by status and urgency by recency", async () => {
    delegate.findMany = async () => [
      { id: "job-1", companyName: "Acme", role: "Engineer", status: "APPLIED" },
      { id: "job-2", companyName: "Beta", role: "Designer", status: "INTERVIEW" },
    ];

    const service = new DashboardService();
    const result = await service.getUpcomingDeadlines("user-1");

    assert.equal(result.totalDeadlines, 2);
    assert.equal(result.deadlines[0].task, "Follow up on application");
    assert.equal(result.deadlines[0].urgency, "High");
    assert.equal(result.deadlines[1].task, "Submit take-home assignment");
    assert.equal(result.deadlines[1].urgency, "Medium");
    assert.match(result.message, /upcoming deadlines/);
  });

  it("reassures when there is nothing due", async () => {
    delegate.findMany = async () => [];

    const service = new DashboardService();
    const result = await service.getUpcomingDeadlines("user-1");

    assert.equal(result.totalDeadlines, 0);
    assert.deepEqual(result.deadlines, []);
    assert.match(result.message, /No immediate deadlines/);
  });
});