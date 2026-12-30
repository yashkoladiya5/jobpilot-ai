import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { MS_PER_DAY } from "../src/utils/dates";

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const delegate = prisma.jobApplication as unknown as JobDelegate;
const originalFindMany = delegate.findMany;

afterEach(() => {
  delegate.findMany = originalFindMany;
});

describe("JobService.getJobsNeedingFollowUp", () => {
  it("returns stale active jobs with their age and tailored suggested action", async () => {
    let args: Record<string, unknown> | undefined;
    delegate.findMany = async (a) => {
      args = a as Record<string, unknown>;
      return [
        {
          id: "job-applied",
          companyName: "Acme",
          role: "Engineer",
          status: "APPLIED",
          updatedAt: new Date(Date.now() - 20 * MS_PER_DAY),
        },
        {
          id: "job-interview",
          companyName: "Beta",
          role: "Designer",
          status: "INTERVIEW",
          updatedAt: new Date(Date.now() - 15 * MS_PER_DAY),
        },
      ];
    };

    const service = new JobService();
    const jobs = await service.getJobsNeedingFollowUp("user-1");

    assert.equal(args?.take, 10);
    assert.deepEqual(args?.orderBy, { updatedAt: "asc" });
    const where = args?.where as {
      userId?: string;
      status?: { in?: string[] };
      updatedAt?: { lte?: Date };
    };
    assert.equal(where.userId, "user-1");
    assert.deepEqual(where.status?.in, ["APPLIED", "INTERVIEW"]);
    assert.ok(where.updatedAt?.lte instanceof Date);
    assert.deepEqual(args?.select, {
      id: true,
      companyName: true,
      role: true,
      status: true,
      updatedAt: true,
    });

    assert.equal(jobs.length, 2);
    assert.equal(jobs[0].id, "job-applied");
    assert.equal(jobs[0].companyName, "Acme");
    assert.ok(jobs[0].daysSinceLastUpdate >= 20);
    assert.match(jobs[0].suggestedAction, /follow-up email/);
    assert.equal(jobs[1].id, "job-interview");
    assert.ok(jobs[1].daysSinceLastUpdate >= 15);
    assert.match(jobs[1].suggestedAction, /interview feedback/);
  });

  it("returns an empty list when no stale active jobs exist", async () => {
    delegate.findMany = async () => [];

    const service = new JobService();
    const jobs = await service.getJobsNeedingFollowUp("user-1");

    assert.deepEqual(jobs, []);
  });
});
