import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";
import { MS_PER_DAY } from "../src/utils/dates";

interface JobDelegate {
  count: (args: unknown) => Promise<number>;
  findMany: (args: unknown) => Promise<unknown[]>;
  groupBy: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalCount = delegate.count;
const originalFindMany = delegate.findMany;
const originalGroupBy = delegate.groupBy;

afterEach(() => {
  delegate.count = originalCount;
  delegate.findMany = originalFindMany;
  delegate.groupBy = originalGroupBy;
});

describe("DashboardService.getDashboardMentalHealthCheck", () => {
  const mockCounts = (totalApplications: number, recentRejections: number) => {
    delegate.count = async (args) => {
      const where = (args as { where: { status?: string } }).where;
      return where.status === "REJECTED" ? recentRejections : totalApplications;
    };
  };

  it("keeps a positive status for a healthy pipeline at the volume boundary", async () => {
    mockCounts(50, 2);

    const service = new DashboardService();
    const result = await service.getDashboardMentalHealthCheck("user-1");

    assert.equal(result.healthStatus, "Good");
    assert.equal(result.totalApplications, 50);
    assert.equal(result.recentRejections, 2);
    assert.match(result.recommendation, /doing great/);
  });

  it("prioritizes stress support when rejections pile up", async () => {
    mockCounts(80, 3);

    const service = new DashboardService();
    const result = await service.getDashboardMentalHealthCheck("user-1");

    assert.equal(result.healthStatus, "Stressed");
    assert.match(result.recommendation, /Mental health comes first/);
  });

  it("flags high-volume burnout risk when rejections are low", async () => {
    mockCounts(51, 0);

    const service = new DashboardService();
    const result = await service.getDashboardMentalHealthCheck("user-1");

    assert.equal(result.healthStatus, "At Risk of Burnout");
    assert.match(result.recommendation, /prioritize quality/);
  });
});

describe("DashboardService.getInterviewConfidenceScore", () => {
  const mockStatuses = (rows: Array<{ status: string; count: number }>) => {
    delegate.groupBy = async () =>
      rows.map((row) => ({ status: row.status, _count: { _all: row.count } }));
  };

  it("returns the empty baseline without applications", async () => {
    mockStatuses([]);

    const service = new DashboardService();
    const result = await service.getInterviewConfidenceScore("user-1");

    assert.equal(result.userId, "user-1");
    assert.equal(result.confidenceScore, 0);
    assert.equal(result.level, "Beginner");
    assert.deepEqual(result.factors, []);
    assert.match(result.advice, /Start applying/);
  });

  it("keeps developing confidence below ten applications", async () => {
    mockStatuses([{ status: "APPLIED", count: 5 }]);

    const service = new DashboardService();
    const result = await service.getInterviewConfidenceScore("user-1");

    assert.equal(result.confidenceScore, 40);
    assert.equal(result.level, "Developing");
    assert.equal(result.factors.length, 1);
    assert.deepEqual(result.factors[0], {
      factor: "Recent Interviews",
      impact: "Needs Improvement",
    });
  });

  it("reaches prepared at the 60-point boundary with one interview", async () => {
    mockStatuses([
      { status: "INTERVIEW", count: 1 },
      { status: "APPLIED", count: 11 },
    ]);

    const service = new DashboardService();
    const result = await service.getInterviewConfidenceScore("user-1");

    // 40 base + 10 interview + 10 volume = 60.
    assert.equal(result.confidenceScore, 60);
    assert.equal(result.level, "Prepared");
    assert.match(result.advice, /polish on behavioral questions/);
    assert.equal(result.factors.length, 2);
  });

  it("caps interview credit and highlights highly confident users", async () => {
    mockStatuses([
      { status: "INTERVIEW", count: 3 },
      { status: "OFFER", count: 1 },
      { status: "APPLIED", count: 16 },
    ]);

    const service = new DashboardService();
    const result = await service.getInterviewConfidenceScore("user-1");

    // 40 base + min(4 * 10, 40) + 10 volume = 90.
    assert.equal(result.confidenceScore, 90);
    assert.equal(result.level, "Highly Confident");
    assert.match(result.advice, /Trust your preparation/);
  });
});

describe("DashboardService.getJobSearchHealthScore", () => {
  const mockCounts = (activeInterviews: number, recentApplications: number) => {
    delegate.count = async (args) => {
      const where = (args as { where: { status?: string } }).where;
      return where.status === "INTERVIEW"
        ? activeInterviews
        : recentApplications;
    };
  };

  it("marks an idle search as needing attention", async () => {
    mockCounts(0, 0);

    const service = new DashboardService();
    const result = await service.getJobSearchHealthScore("user-1");

    assert.equal(result.healthScore, 50);
    assert.equal(result.status, "Needs Attention");
    assert.deepEqual(result.metrics, { activeInterviews: 0, recentApplications: 0 });
  });

  it("marks a moderate pipeline as good", async () => {
    mockCounts(1, 5);

    const service = new DashboardService();
    const result = await service.getJobSearchHealthScore("user-1");

    // 50 base + 10 recent + 10 interview = 70.
    assert.equal(result.healthScore, 70);
    assert.equal(result.status, "Good");
  });

  it("marks the 80-point boundary as excellent and caps bonuses", async () => {
    mockCounts(1, 10);

    const service = new DashboardService();
    const result = await service.getJobSearchHealthScore("user-1");

    // 50 base + 20 recent + 10 interview = 80.
    assert.equal(result.healthScore, 80);
    assert.equal(result.status, "Excellent");

    mockCounts(5, 50);
    const capped = await service.getJobSearchHealthScore("user-1");
    // 50 base + min(100, 30) + min(50, 20) = 100.
    assert.equal(capped.healthScore, 100);
    assert.equal(capped.status, "Excellent");
  });
});

describe("DashboardService.suggestNextAction", () => {
  const today = new Date();

  it("prioritizes interview preparation for an active interview", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [
        { id: "job-int", companyName: "Acme", role: "Engineer", status: "INTERVIEW" },
      ];
    };

    const service = new DashboardService();
    const result = await service.suggestNextAction("user-1");

    assert.deepEqual(args?.orderBy, { createdAt: "desc" });
    assert.equal(args?.take, 1);
    assert.equal(result.actionType, "INTERVIEW_PREP");
    assert.equal(result.targetId, "job-int");
    assert.match(result.details, /Acme/);
  });

  it("suggests a follow-up for an application older than a week", async () => {
    delegate.findMany = async (args) => {
      const where = (args as { where: { status: string } }).where;
      if (where.status === "INTERVIEW") return [];
      return [
        {
          id: "job-old",
          companyName: "Beta",
          role: "Designer",
          status: "APPLIED",
          createdAt: new Date(Date.now() - 8 * MS_PER_DAY),
        },
      ];
    };

    const service = new DashboardService();
    const result = await service.suggestNextAction("user-1");

    assert.equal(result.actionType, "FOLLOW_UP");
    assert.equal(result.targetId, "job-old");
    assert.match(result.details, /over a week since you applied to Beta/);
  });

  it("suggests applying when the newest application is recent", async () => {
    delegate.findMany = async (args) => {
      const where = (args as { where: { status: string } }).where;
      if (where.status === "INTERVIEW") return [];
      return [
        {
          id: "job-new",
          companyName: "Gamma",
          role: "Analyst",
          status: "APPLIED",
          createdAt: today,
        },
      ];
    };

    const service = new DashboardService();
    const result = await service.suggestNextAction("user-1");

    assert.equal(result.actionType, "APPLY");
    assert.equal(result.targetId, null);
    assert.match(result.details, /submit at least 2 new applications/);
  });
});
