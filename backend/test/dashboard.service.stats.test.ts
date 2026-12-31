import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";

interface JobDelegate {
  count: (args: unknown) => Promise<number>;
  findMany: (args: unknown) => Promise<unknown[]>;
  groupBy: (args: unknown) => Promise<unknown[]>;
}

interface ResumeDelegate {
  count: (args: unknown) => Promise<number>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const originalCount = jobDelegate.count;
const originalFindMany = jobDelegate.findMany;
const originalGroupBy = jobDelegate.groupBy;
const originalResumeCount = resumeDelegate.count;

afterEach(() => {
  jobDelegate.count = originalCount;
  jobDelegate.findMany = originalFindMany;
  jobDelegate.groupBy = originalGroupBy;
  resumeDelegate.count = originalResumeCount;
});

describe("DashboardService.getStats", () => {
  const mockState = (state: {
    total: number;
    interviews: number;
    recent: number;
    monthly: number;
    resumes: number;
  }) => {
    const recent = [
      {
        id: "job-1",
        companyName: "Acme",
        role: "Engineer",
        status: "INTERVIEW",
        appliedDate: new Date("2026-06-01T00:00:00Z"),
      },
    ];
    const seen: Record<string, unknown>[] = [];
    jobDelegate.count = async (args) => {
      const where = (args as { where: Record<string, unknown> }).where;
      seen.push(where);
      if (where.status === "INTERVIEW") return state.interviews;
      if (where.appliedDate && !where.status) {
        // The service issues two windowed counts: 7-day recent and 30-day monthly.
        const sorted = seen.filter((entry) => entry.appliedDate && !entry.status);
        return sorted.length === 1 ? state.recent : state.monthly;
      }
      return state.total;
    };
    jobDelegate.groupBy = async () =>
      state.total === 0
        ? []
        : [
            { status: "APPLIED", _count: { status: 2 } },
            { status: "INTERVIEW", _count: { status: state.interviews } },
          ];
    jobDelegate.findMany = async () => recent;
    resumeDelegate.count = async () => state.resumes;
  };

  it("aggregates counts, statuses, recent activity and resume count", async () => {
    mockState({ total: 8, interviews: 3, recent: 2, monthly: 5, resumes: 2 });

    const service = new DashboardService();
    const result = await service.getStats("user-1");

    assert.equal(result.totalApplications, 8);
    assert.deepEqual(result.byStatus, [
      { status: "APPLIED", count: 2 },
      { status: "INTERVIEW", count: 3 },
    ]);
    assert.equal(result.recentApplications.length, 1);
    assert.equal(result.recentApplications[0].companyName, "Acme");
    assert.equal(result.recentActivity, 2);
    assert.equal(result.monthlyActivity, 5);
    assert.equal(result.resumeCount, 2);
    assert.equal(result.activeInterviews, 3);
    // 3 of 8 -> 37.5, not rounded to a whole percent.
    assert.equal(result.activeInterviewRate, 37.5);
  });

  it("rounds the interview rate to one decimal and guards the empty pipeline", async () => {
    mockState({ total: 0, interviews: 0, recent: 0, monthly: 0, resumes: 0 });

    const service = new DashboardService();
    const empty = await service.getStats("user-1");
    assert.equal(empty.totalApplications, 0);
    assert.equal(empty.activeInterviewRate, 0);
    assert.deepEqual(empty.byStatus, []);

    mockState({ total: 3, interviews: 1, recent: 0, monthly: 0, resumes: 1 });
    const rounded = await new DashboardService().getStats("user-1");
    // 1/3 * 100 = 33.333... -> 33.3
    assert.equal(rounded.activeInterviewRate, 33.3);
  });
});
