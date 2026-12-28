import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { ApplicationStatus } from "@prisma/client";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";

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
  status: "APPLIED",
  notes: "",
  ...overrides,
});

const expectApiError = async (
  run: () => Promise<unknown>,
  statusCode: number,
): Promise<void> => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, statusCode);
    return true;
  });
};

describe("JobService.updateJobStatus", () => {
  it("rejects an unknown status before touching the database", async () => {
    let queried = false;
    delegate.findFirst = async () => {
      queried = true;
      return ownedJob();
    };

    const service = new JobService();
    await expectApiError(
      () =>
        service.updateJobStatus(
          "user-1",
          "job-1",
          "NOT_A_STATUS" as unknown as ApplicationStatus,
        ),
      400,
    );
    assert.equal(queried, false);
  });

  it("updates a valid status on an owned job", async () => {
    let args: { where: { id: string }; data: { status: string } } | undefined;
    delegate.findFirst = async () => ownedJob();
    delegate.update = async (a) => {
      args = a as typeof args;
      return { id: "job-1" };
    };

    const service = new JobService();
    await service.updateJobStatus("user-1", "job-1", ApplicationStatus.INTERVIEW);

    assert.deepEqual(args?.where, { id: "job-1" });
    assert.equal(args?.data.status, "INTERVIEW");
  });

  it("returns 404 when the job belongs to someone else", async () => {
    delegate.findFirst = async () => null;

    const service = new JobService();
    await expectApiError(
      () => service.updateJobStatus("user-1", "job-1", ApplicationStatus.INTERVIEW),
      404,
    );
  });
});

describe("JobService.updateJobNote", () => {
  it("trims the notes and stores null for a blank note", async () => {
    const updates: (string | null)[] = [];
    delegate.findFirst = async () => ownedJob();
    delegate.update = async (a) => {
      const data = (a as { data: { notes: string | null } }).data;
      updates.push(data.notes);
      return { id: "job-1" };
    };

    const service = new JobService();
    await service.updateJobNote("user-1", "job-1", "  remember to follow up  ");
    await service.updateJobNote("user-1", "job-1", "   ");

    assert.equal(updates[0], "remember to follow up");
    // A blank note clears the column instead of storing empty strings.
    assert.equal(updates[1], null);
  });

  it("rejects notes beyond the 2000 character cap", async () => {
    delegate.findFirst = async () => ownedJob();

    const service = new JobService();
    await expectApiError(
      () => service.updateJobNote("user-1", "job-1", "n".repeat(2001)),
      400,
    );
  });

  it("treats a non-string notes value as blank", async () => {
    let stored: string | null | undefined;
    delegate.findFirst = async () => ownedJob();
    delegate.update = async (a) => {
      stored = (a as { data: { notes: string | null } }).data.notes;
      return { id: "job-1" };
    };

    const service = new JobService();
    await service.updateJobNote(
      "user-1",
      "job-1",
      12345 as unknown as string,
    );
    assert.equal(stored, null);
  });
});

describe("JobService.archiveJob", () => {
  it("prefixes the archived marker and sets the withdrawn status", async () => {
    let args: { data: { status: string; notes: string } } | undefined;
    delegate.findFirst = async () => ownedJob({ notes: "original notes" });
    delegate.update = async (a) => {
      args = a as typeof args;
      return { id: "job-1" };
    };

    const service = new JobService();
    await service.archiveJob("user-1", "job-1");

    assert.equal(args?.data.status, "WITHDRAWN");
    assert.match(args?.data.notes ?? "", /^\[ARCHIVED on .+\]\n/);
    assert.match(args?.data.notes ?? "", /original notes$/);
  });

  it("does not stack the marker when archiving twice", async () => {
    let args: { data: { notes: string } } | undefined;
    const marker = "[ARCHIVED on 2026-01-01T00:00:00.000Z]\nkeep me";
    delegate.findFirst = async () => ownedJob({ notes: marker });
    delegate.update = async (a) => {
      args = a as typeof args;
      return { id: "job-1" };
    };

    const service = new JobService();
    await service.archiveJob("user-1", "job-1");

    // The existing marker is preserved verbatim; no second prefix.
    assert.equal(args?.data.notes, marker);
  });
});

describe("JobService.deleteJob and restoreJobApplication", () => {
  it("deletes only after the ownership check passes", async () => {
    let deleted: string | undefined;
    delegate.findFirst = async () => ownedJob();
    delegate.delete = async (a) => {
      deleted = (a as { where: { id: string } }).where.id;
      return { id: "job-1" };
    };

    const service = new JobService();
    await service.deleteJob("user-1", "job-1");
    assert.equal(deleted, "job-1");
  });

  it("does not delete when the job is missing", async () => {
    let deleted = false;
    delegate.findFirst = async () => null;
    delegate.delete = async () => {
      deleted = true;
      return {};
    };

    const service = new JobService();
    await expectApiError(() => service.deleteJob("user-1", "job-1"), 404);
    assert.equal(deleted, false);
  });

  it("restores only withdrawn or rejected jobs", async () => {
    let args: { data: { status: string } } | undefined;
    delegate.update = async (a) => {
      args = a as typeof args;
      return { id: "job-1" };
    };

    const service = new JobService();

    delegate.findFirst = async () => ownedJob({ status: "APPLIED" });
    await expectApiError(
      () => service.restoreJobApplication("user-1", "job-1"),
      400,
    );

    delegate.findFirst = async () => ownedJob({ status: "WITHDRAWN" });
    await service.restoreJobApplication("user-1", "job-1");
    assert.equal(args?.data.status, "SAVED");

    delegate.findFirst = async () => ownedJob({ status: "REJECTED" });
    await service.restoreJobApplication("user-1", "job-1");
    assert.equal(args?.data.status, "SAVED");
  });
});