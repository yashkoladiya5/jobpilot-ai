import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";

interface Delegate {
  findFirst: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
  delete: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.jobApplication as unknown as Delegate;
const originalFindFirst = delegate.findFirst;
const originalUpdate = delegate.update;
const originalDelete = delegate.delete;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.update = originalUpdate;
  delegate.delete = originalDelete;
});

const ownedJob = (overrides: Record<string, unknown> = {}) => ({
  id: "job-1",
  userId: "user-1",
  companyName: "Acme",
  role: "Engineer",
  status: "INTERVIEW",
  notes: "",
  ...overrides,
});

const captureUpdateId = (ids: string[]) =>
  async (args: unknown) => {
    ids.push((args as { where: { id: string } }).where.id);
    return { id: (args as { where: { id: string } }).where.id };
  };

describe("JobService mutation id normalization", () => {
  it("updateJob queries with trimmed ids and updates the canonical row id", async () => {
    let lookupArgs: unknown;
    const updatedIds: string[] = [];
    delegate.findFirst = async (args) => {
      lookupArgs = args;
      return ownedJob();
    };
    delegate.update = captureUpdateId(updatedIds);

    const service = new JobService();
    await service.updateJob(" user-1 ", "  job-1  ", { role: "  Staff Engineer  " });

    assert.deepEqual(
      (lookupArgs as { where: { id: string; userId: string } }).where,
      { id: "job-1", userId: "user-1" },
    );
    assert.deepEqual(updatedIds, ["job-1"]);
  });

  it("updateJobStatus and updateJobNote write through the canonical job id", async () => {
    const updatedIds: string[] = [];
    delegate.findFirst = async () => ownedJob();
    delegate.update = captureUpdateId(updatedIds);

    const service = new JobService();
    await service.updateJobStatus("user-1", " job-1 ", "OFFER" as never);
    await service.updateJobNote("user-1", " job-1 ", "note");

    assert.deepEqual(updatedIds, ["job-1", "job-1"]);
  });

  it("archiveJob, deleteJob and restoreJobApplication use the canonical id", async () => {
    const updatedIds: string[] = [];
    const deletedIds: string[] = [];
    delegate.findFirst = async () => ownedJob({ status: "WITHDRAWN" });
    delegate.update = captureUpdateId(updatedIds);
    delegate.delete = async (args) => {
      deletedIds.push((args as { where: { id: string } }).where.id);
      return { id: "job-1" };
    };

    const service = new JobService();
    await service.archiveJob("user-1", " job-1 ");
    await service.deleteJob("user-1", " job-1 ");
    await service.restoreJobApplication("user-1", " job-1 ");

    assert.deepEqual(updatedIds, ["job-1", "job-1"]);
    assert.deepEqual(deletedIds, ["job-1"]);
  });

  it("note-appending workflows update the canonical id", async () => {
    const updatedIds: string[] = [];
    delegate.findFirst = async () => ownedJob({ status: "INTERVIEW" });
    delegate.update = captureUpdateId(updatedIds);

    const service = new JobService();
    await service.scheduleInterview("user-1", " job-1 ", {
      date: "2026-01-15",
      type: "phone",
    });
    await service.submitInterviewFeedback("user-1", " job-1 ", {
      rating: 4,
      notes: "Good chat",
    });
    await service.addJobContact("user-1", " job-1 ", {
      name: "Ada",
      email: "ada@example.com",
      role: "Recruiter",
    });

    assert.deepEqual(updatedIds, ["job-1", "job-1", "job-1"]);
  });
});
