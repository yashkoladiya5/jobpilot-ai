import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.findMany = originalFindMany;
});

describe("DashboardService deterministic row selection", () => {
  it("base recommendations on the most recently created application", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [{ role: "Data Scientist" }];
    };

    const service = new DashboardService();
    const recs = await service.getRecommendedJobs("user-1");

    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(recs[0].title, "Senior Data Scientist");
  });

  it("generates the interview prep guide for the most recently updated interview", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [{ companyName: "Acme", role: "Backend Engineer" }];
    };

    const service = new DashboardService();
    const result = await service.getInterviewPrepGuide("user-1");

    assert.deepEqual(args?.orderBy, { updatedAt: "desc" });
    assert.equal(args?.take, 1);
    assert.equal(result.hasUpcomingInterviews, true);
    assert.equal(result.guide?.company, "Acme");
    assert.ok(result.guide?.commonQuestions.some((q) => q.includes("Backend Engineer")));
  });

  it("returns an empty prep-guide payload without an interview", async () => {
    delegate.findMany = async () => [];

    const service = new DashboardService();
    const result = await service.getInterviewPrepGuide("user-1");

    assert.equal(result.hasUpcomingInterviews, false);
    assert.equal(result.guide, null);
    assert.match(result.message, /Keep applying/);
  });

  it("orders upcoming deadlines by the most recently updated applications", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [
        { id: "job-1", companyName: "Acme", role: "Engineer", status: "APPLIED" },
        { id: "job-2", companyName: "Beta", role: "Designer", status: "INTERVIEW" },
      ];
    };

    const service = new DashboardService();
    const result = await service.getUpcomingDeadlines("user-1");

    assert.deepEqual(args?.orderBy, { updatedAt: "desc" });
    assert.equal(args?.take, 5);
    assert.equal(result.deadlines[0].jobId, "job-1");
    assert.ok(result.deadlines[0].deadlineDate < result.deadlines[1].deadlineDate);
  });
});
