import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { ApplicationStatus } from "@prisma/client";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findFirst: (args: unknown) => Promise<unknown>;
  updateMany: (args: unknown) => Promise<{ count: number }>;
  deleteMany: (args: unknown) => Promise<{ count: number }>;
  create: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.jobApplication as unknown as Delegate;
const originalFindFirst = delegate.findFirst;
const originalUpdateMany = delegate.updateMany;
const originalDeleteMany = delegate.deleteMany;
const originalCreate = delegate.create;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.updateMany = originalUpdateMany;
  delegate.deleteMany = originalDeleteMany;
  delegate.create = originalCreate;
});

const expectBadRequest = async (run: () => Promise<unknown>): Promise<void> => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, 400);
    return true;
  });
};

describe("JobService bulk operations", () => {
  it("bulkUpdateJobStatus validates the status and the id list", async () => {
    let queried = false;
    delegate.updateMany = async () => {
      queried = true;
      return { count: 0 };
    };

    const service = new JobService();
    // An unknown status is rejected before any statement runs.
    await expectBadRequest(() =>
      service.bulkUpdateJobStatus(
        "user-1",
        ["job-1"],
        "NOT_A_STATUS" as unknown as ApplicationStatus,
      ),
    );
    // An empty id list is rejected too.
    await expectBadRequest(() =>
      service.bulkUpdateJobStatus("user-1", [], ApplicationStatus.SAVED),
    );
    assert.equal(queried, false);
  });

  it("bulkUpdateJobStatus scopes the update to the owner", async () => {
    let args: { where: Record<string, unknown>; data: { status: string } } | undefined;
    delegate.updateMany = async (a) => {
      args = a as typeof args;
      return { count: 2 };
    };

    const service = new JobService();
    const result = await service.bulkUpdateJobStatus(
      "user-1",
      ["job-1", "job-2"],
      ApplicationStatus.INTERVIEW,
    );

    assert.equal(result.count, 2);
    const idFilter = args?.where.id as { in: string[] };
    assert.deepEqual(idFilter.in, ["job-1", "job-2"]);
    assert.equal(args?.where.userId, "user-1");
    assert.equal(args?.data.status, "INTERVIEW");
  });

  it("bulkDeleteJobs rejects an empty list and scopes deletes to the owner", async () => {
    let args: { where: Record<string, unknown> } | undefined;
    delegate.deleteMany = async (a) => {
      args = a as typeof args;
      return { count: 1 };
    };

    const service = new JobService();
    await expectBadRequest(() => service.bulkDeleteJobs("user-1", []));

    const result = await service.bulkDeleteJobs("user-1", ["job-1"]);
    assert.equal(result.count, 1);
    const idFilter = args?.where.id as { in: string[] };
    assert.deepEqual(idFilter.in, ["job-1"]);
    assert.equal(args?.where.userId, "user-1");
  });

  it("bulkArchiveJobs rejects an empty list and sets the withdrawn state", async () => {
    let args: { where: Record<string, unknown>; data: { status: string } } | undefined;
    delegate.updateMany = async (a) => {
      args = a as typeof args;
      return { count: 3 };
    };

    const service = new JobService();
    await expectBadRequest(() => service.bulkArchiveJobs("user-1", []));

    const result = await service.bulkArchiveJobs("user-1", ["job-1", "job-2", "job-3"]);
    assert.equal(result.count, 3);
    assert.equal(args?.data.status, "WITHDRAWN");
    assert.equal(args?.where.userId, "user-1");
  });
  it("rejects non-array and non-string id lists before any bulk statement", async () => {
    let queried = false;
    delegate.updateMany = async () => {
      queried = true;
      return { count: 0 };
    };
    delegate.deleteMany = async () => {
      queried = true;
      return { count: 0 };
    };

    const service = new JobService();
    const badLists: unknown[] = ["job-1", 42, null, { id: "job-1" }, ["job-1", 5]];
    for (const bad of badLists) {
      await expectBadRequest(() =>
        service.bulkUpdateJobStatus(
          "user-1",
          bad as unknown as string[],
          ApplicationStatus.INTERVIEW,
        ),
      );
      await expectBadRequest(() =>
        service.bulkDeleteJobs("user-1", bad as unknown as string[]),
      );
      await expectBadRequest(() =>
        service.bulkArchiveJobs("user-1", bad as unknown as string[]),
      );
    }
    assert.equal(queried, false);
  });
});

describe("JobService.duplicateJobApplication", () => {
  it("copies the job with a (Copy) role suffix and a saved status", async () => {
    let args: { data: Record<string, unknown> } | undefined;
    delegate.findFirst = async () => ({
      id: "job-1",
      userId: "user-1",
      companyName: "Acme",
      role: "Engineer",
      jobUrl: "https://acme.example/jobs/1",
      salaryRange: "$100k",
      location: "Remote",
      status: "APPLIED",
      notes: "original notes",
      resumeId: "resume-1",
    });
    delegate.create = async (a) => {
      args = a as typeof args;
      return { id: "job-2" };
    };

    const service = new JobService();
    await service.duplicateJobApplication("user-1", "job-1");

    assert.equal(args?.data.userId, "user-1");
    assert.equal(args?.data.companyName, "Acme");
    assert.equal(args?.data.role, "Engineer (Copy)");
    assert.equal(args?.data.status, "SAVED");
    assert.equal(args?.data.jobUrl, "https://acme.example/jobs/1");
    assert.equal(args?.data.salaryRange, "$100k");
    assert.equal(args?.data.location, "Remote");
    assert.equal(args?.data.resumeId, "resume-1");
    assert.match(String(args?.data.notes), /^\[Copied from original\]\n/);
    assert.match(String(args?.data.notes), /original notes$/);
  });

  it("omits the notes marker for a job without notes", async () => {
    let args: { data: Record<string, unknown> } | undefined;
    delegate.findFirst = async () => ({
      id: "job-1",
      userId: "user-1",
      companyName: "Acme",
      role: "Engineer",
      jobUrl: null,
      salaryRange: null,
      location: null,
      status: "SAVED",
      notes: null,
      resumeId: null,
    });
    delegate.create = async (a) => {
      args = a as typeof args;
      return { id: "job-2" };
    };

    const service = new JobService();
    await service.duplicateJobApplication("user-1", "job-1");

    assert.equal(args?.data.notes, undefined);
    assert.equal(args?.data.role, "Engineer (Copy)");
  });

  it("does not duplicate a job owned by someone else", async () => {
    let created = false;
    delegate.findFirst = async () => null;
    delegate.create = async () => {
      created = true;
      return {};
    };

    const service = new JobService();
    await assert.rejects(
      () => service.duplicateJobApplication("user-1", "job-1"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
    assert.equal(created, false);
  });
});