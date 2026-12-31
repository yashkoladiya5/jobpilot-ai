import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { MS_PER_DAY } from "../src/utils/dates";

interface Delegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as Delegate;
const originalFindMany = delegate.findMany;
const originalNow = Date.now;

afterEach(() => {
  delegate.findMany = originalFindMany;
  Date.now = originalNow;
});

describe("JobService.getJobNotesSummary scan edges", () => {
  it("averages all returned notes while capping recent notes at five", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return Array.from({ length: 7 }, (_, i) => ({
        id: `job-${i}`,
        companyName: "Acme",
        role: "Engineer",
        notes: "x".repeat(i + 1),
        updatedAt: new Date(),
      }));
    };

    const service = new JobService();
    const result = await service.getJobNotesSummary("user-1");

    assert.equal(args?.take, 20);
    assert.deepEqual(args?.orderBy, { updatedAt: "desc" });
    assert.deepEqual(args?.where, { userId: "user-1", notes: { not: "" } });
    assert.equal(result.totalJobsWithNotes, 7);
    assert.equal(result.averageNoteLength, 4);
    assert.equal(result.recentNotes.length, 5);
  });
});

describe("JobService.getJobActionItems threshold edges", () => {
  it("skips fresh applications and offers below their thresholds", async () => {
    const now = Date.now();
    delegate.findMany = async () => [
      {
        id: "job-offer-fresh",
        companyName: "Acme",
        role: "Engineer",
        status: "OFFER",
        updatedAt: new Date(now - 2 * MS_PER_DAY),
      },
      {
        id: "job-applied-edge",
        companyName: "Beta",
        role: "Engineer",
        status: "APPLIED",
        updatedAt: new Date(now - 7 * MS_PER_DAY),
      },
      {
        id: "job-interview-fresh",
        companyName: "Gamma",
        role: "Engineer",
        status: "INTERVIEW",
        updatedAt: new Date(now),
      },
    ];

    const service = new JobService();
    const items = await service.getJobActionItems("user-1");
    const byJob = new Map(items.map((item) => [item.jobId, item]));

    assert.equal(byJob.has("job-offer-fresh"), false);
    assert.equal(byJob.get("job-applied-edge")?.type, "FOLLOW_UP");
    assert.equal(byJob.get("job-applied-edge")?.priority, "MEDIUM");
    assert.equal(byJob.get("job-interview-fresh")?.type, "PREPARE");
  });
});

describe("JobService.getJobApplicationVelocity week boundaries", () => {
  it("assigns exact 7, 14 and 21 day boundaries to the right week buckets", async () => {
    const now = Date.UTC(2026, 0, 31, 0, 0, 0);
    Date.now = () => now;
    const atAge = (days: number) => ({ createdAt: new Date(now - days * MS_PER_DAY) });
    delegate.findMany = async () => [atAge(0), atAge(7), atAge(14), atAge(21), atAge(28)];

    const service = new JobService();
    const result = await service.getJobApplicationVelocity("user-1");

    assert.equal(result.totalLast4Weeks, 5);
    assert.deepEqual(result.weeklyVelocity, [2, 1, 1, 1]);
    assert.equal(result.currentPace, 1);
    assert.equal(result.trend, "stable");
  });
});
