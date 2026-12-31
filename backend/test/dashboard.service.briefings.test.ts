import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { DashboardService } from "../src/services/dashboard.service";

interface JobDelegate {
  count: (args: unknown) => Promise<number>;
  findFirst: (args: unknown) => Promise<unknown>;
}

interface ResumeDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

interface InterviewSessionDelegate {
  count: (args: unknown) => Promise<number>;
}

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const sessionDelegate = prisma.interviewSession as unknown as InterviewSessionDelegate;
const userDelegate = prisma.user as unknown as UserDelegate;

const originalJobCount = jobDelegate.count;
const originalJobFindFirst = jobDelegate.findFirst;
const originalResumeFindMany = resumeDelegate.findMany;
const originalSessionCount = sessionDelegate.count;
const originalUserFindUnique = userDelegate.findUnique;

afterEach(() => {
  jobDelegate.count = originalJobCount;
  jobDelegate.findFirst = originalJobFindFirst;
  resumeDelegate.findMany = originalResumeFindMany;
  sessionDelegate.count = originalSessionCount;
  userDelegate.findUnique = originalUserFindUnique;
});

const mockFocusCounts = (counts: {
  total: number;
  interviews: number;
  offers: number;
  stale: number;
}) => {
  jobDelegate.count = async (args) => {
    const where = (args as { where: Record<string, unknown> }).where;
    if (where.status === "INTERVIEW") return counts.interviews;
    if (where.status === "OFFER") return counts.offers;
    if (where.status && typeof where.status === "object") return counts.stale;
    return counts.total;
  };
};

describe("DashboardService.getDailyFocusSuggestion", () => {
  it("prioritizes evaluating open offers", async () => {
    mockFocusCounts({ total: 12, interviews: 2, offers: 1, stale: 3 });

    const service = new DashboardService();
    const result = await service.getDailyFocusSuggestion("user-1");

    assert.equal(result.focus, "evaluate-offer");
    assert.match(result.action, /1 open offer\(s\)/);
    assert.deepEqual(result.counts, { total: 12, interviews: 2, offers: 1, stale: 3 });
  });

  it("prepares for active interviews when there are no offers", async () => {
    mockFocusCounts({ total: 5, interviews: 2, offers: 0, stale: 1 });

    const service = new DashboardService();
    const result = await service.getDailyFocusSuggestion("user-1");

    assert.equal(result.focus, "prep-interview");
    assert.match(result.action, /2 active interview pipeline/);
  });

  it("follows up on stale applications when the active pipeline is quiet", async () => {
    mockFocusCounts({ total: 4, interviews: 0, offers: 0, stale: 3 });

    const service = new DashboardService();
    const result = await service.getDailyFocusSuggestion("user-1");

    assert.equal(result.focus, "follow-up");
    assert.match(result.action, /3 application\(s\) untouched/);
  });

  it("suggests applying when the pipeline is fresh", async () => {
    mockFocusCounts({ total: 2, interviews: 0, offers: 0, stale: 0 });

    const service = new DashboardService();
    const result = await service.getDailyFocusSuggestion("user-1");

    assert.equal(result.focus, "apply");
    assert.match(result.action, /apply to 2 new roles/i);
  });
});

describe("DashboardService.getExecutiveBriefing", () => {
  const mockUser = () => {
    userDelegate.findUnique = async () => ({ id: "user-1" });
  };

  it("reports an active search with the primary resume and top priority job", async () => {
    mockUser();
    jobDelegate.count = async (args) => {
      const where = (args as { where: { status?: unknown } }).where;
      return where.status ? 4 : 10;
    };
    jobDelegate.findFirst = async () => ({ companyName: "Acme", role: "Engineer" });
    resumeDelegate.findMany = async () => [
      { fileName: "secondary.pdf", isPrimary: false },
      { fileName: "primary.pdf", isPrimary: true },
    ];
    sessionDelegate.count = async () => 3;

    const service = new DashboardService();
    const result = await service.getExecutiveBriefing("user-1");

    assert.equal(result.totalApplications, 10);
    assert.equal(result.activePipelineCount, 4);
    assert.equal(result.primaryResumeName, "primary.pdf");
    assert.equal(result.interviewsCompleted, 3);
    assert.deepEqual(result.topPriorityJob, { companyName: "Acme", role: "Engineer" });
    assert.equal(result.readinessStatus, "Active Search");
  });

  it("marks a resume-only account as resume ready and falls back to the first resume", async () => {
    mockUser();
    jobDelegate.count = async () => 0;
    jobDelegate.findFirst = async () => null;
    resumeDelegate.findMany = async () => [
      { fileName: "latest.pdf", isPrimary: false },
    ];
    sessionDelegate.count = async () => 0;

    const service = new DashboardService();
    const result = await service.getExecutiveBriefing("user-1");

    assert.equal(result.primaryResumeName, "latest.pdf");
    assert.equal(result.topPriorityJob, null);
    assert.equal(result.readinessStatus, "Resume Ready");
  });

  it("marks a fresh account without resumes as setup needed", async () => {
    mockUser();
    jobDelegate.count = async () => 3;
    jobDelegate.findFirst = async () => null;
    resumeDelegate.findMany = async () => [];
    sessionDelegate.count = async () => 0;

    const service = new DashboardService();
    const result = await service.getExecutiveBriefing("user-1");

    assert.equal(result.primaryResumeName, null);
    assert.equal(result.readinessStatus, "Setup Needed");
  });
});

describe("DashboardService.getSearchVelocityBenchmark", () => {
  const runWith = async (applicationsPast30Days: number) => {
    let where: Record<string, unknown> | undefined;
    jobDelegate.count = async (args) => {
      where = (args as { where: Record<string, unknown> }).where;
      return applicationsPast30Days;
    };
    const service = new DashboardService();
    const result = await service.getSearchVelocityBenchmark("user-1");
    return { result, where };
  };

  it("marks a high cadence as on track", async () => {
    const { result, where } = await runWith(30);

    assert.equal(result.applicationsPast30Days, 30);
    assert.equal(result.weeklyAverageCadence, 7.1);
    assert.equal(result.paceStatus, "On Track");
    assert.match(result.recommendation, /Exceptional velocity/);
    assert.ok((where?.appliedDate as { gte?: Date })?.gte instanceof Date);
  });

  it("marks a mid cadence as moderate", async () => {
    const { result } = await runWith(10);

    assert.equal(result.weeklyAverageCadence, 2.4);
    assert.equal(result.paceStatus, "Moderate");
    assert.match(result.recommendation, /1 application per weekday/);
  });

  it("flags low momentum for a quiet month", async () => {
    const { result } = await runWith(2);

    assert.equal(result.weeklyAverageCadence, 0.5);
    assert.equal(result.paceStatus, "Low Momentum");
    assert.match(result.recommendation, /Aim for 1 application/);
  });
});
