import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { ApplicationStatus } from "@prisma/client";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";
import { updateJobSchema } from "../src/validators/job.validator";

interface Delegate {
  findFirst: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
  delete: (args: unknown) => Promise<unknown>;
  create: (args: unknown) => Promise<unknown>;
}

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.jobApplication as unknown as Delegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const originalFindFirst = delegate.findFirst;
const originalUpdate = delegate.update;
const originalDelete = delegate.delete;
const originalCreate = delegate.create;
const originalResumeFindFirst = resumeDelegate.findFirst;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
  delegate.update = originalUpdate;
  delegate.delete = originalDelete;
  delegate.create = originalCreate;
  resumeDelegate.findFirst = originalResumeFindFirst;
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

describe("JobService.createJob", () => {
  it("creates a job with trimmed fields and the default status", async () => {
    let args: { data: Record<string, unknown> } | undefined;
    delegate.create = async (a) => {
      args = a as typeof args;
      return { id: "job-1" };
    };

    const service = new JobService();
    await service.createJob("user-1", {
      companyName: "  Acme  ",
      role: "  Engineer  ",
      jobUrl: "  https://acme.example/jobs/1  ",
      salaryRange: "  $100k - $120k  ",
      location: "  Remote  ",
      notes: "  referred by Ada  ",
    });

    assert.equal(args?.data.userId, "user-1");
    assert.equal(args?.data.companyName, "Acme");
    assert.equal(args?.data.role, "Engineer");
    assert.equal(args?.data.jobUrl, "https://acme.example/jobs/1");
    assert.equal(args?.data.salaryRange, "$100k - $120k");
    assert.equal(args?.data.location, "Remote");
    assert.equal(args?.data.notes, "referred by Ada");
    assert.equal(args?.data.status, "SAVED");
    assert.equal(args?.data.resumeId, null);
  });

  it("validates and trims a linked resume id", async () => {
    const lookups: unknown[] = [];
    let args: { data: Record<string, unknown> } | undefined;
    resumeDelegate.findFirst = async (a) => {
      lookups.push(a);
      return { id: "res-1" };
    };
    delegate.create = async (a) => {
      args = a as typeof args;
      return { id: "job-1" };
    };

    const service = new JobService();
    await service.createJob("user-1", {
      companyName: "Acme",
      role: "Engineer",
      resumeId: "  res-1  ",
    });

    assert.deepEqual(
      (lookups[0] as { where: unknown }).where,
      { id: "res-1", userId: "user-1" },
    );
    assert.equal(args?.data.resumeId, "res-1");
  });

  it("rejects a resume that belongs to another user before creating", async () => {
    let created = false;
    resumeDelegate.findFirst = async () => null;
    delegate.create = async () => {
      created = true;
      return {};
    };

    const service = new JobService();
    await expectApiError(
      () =>
        service.createJob("user-1", {
          companyName: "Acme",
          role: "Engineer",
          resumeId: "res-foreign",
        }),
      400,
    );
    assert.equal(created, false);
  });

  it("rejects non-string or blank company and role before touching the database", async () => {
    let touched = false;
    resumeDelegate.findFirst = async () => {
      touched = true;
      return { id: "res-1" };
    };
    delegate.create = async () => {
      touched = true;
      return {};
    };

    const service = new JobService();
    await expectApiError(
      () =>
        service.createJob("user-1", {
          companyName: 123 as unknown as string,
          role: "Engineer",
        }),
      400,
    );
    await expectApiError(
      () => service.createJob("user-1", { companyName: "  ", role: "Engineer" }),
      400,
    );
    await expectApiError(
      () =>
        service.createJob("user-1", {
          companyName: "Acme",
          role: ["Engineer"] as unknown as string,
        }),
      400,
    );
    await expectApiError(
      () => service.createJob("user-1", { companyName: "Acme", role: "   " }),
      400,
    );
    assert.equal(touched, false);
  });

  it("rejects an unknown initial status before looking up the resume", async () => {
    let touched = false;
    resumeDelegate.findFirst = async () => {
      touched = true;
      return { id: "res-1" };
    };

    const service = new JobService();
    await expectApiError(
      () =>
        service.createJob("user-1", {
          companyName: "Acme",
          role: "Engineer",
          status: "NOT_A_STATUS" as unknown as ApplicationStatus,
        }),
      400,
    );
    assert.equal(touched, false);
  });
});

describe("JobService.updateJob", () => {
  it("clears every nullable field from a validated blank-only update payload", async () => {
    let args: { data: Record<string, unknown> } | undefined;
    delegate.findFirst = async () => ownedJob();
    delegate.update = async (a) => {
      args = a as typeof args;
      return { id: "job-1" };
    };
    const parsed = updateJobSchema.parse({
      body: {
        jobUrl: "   ",
        salaryRange: "",
        location: "  ",
        notes: " ",
        resumeId: "  ",
      },
    });

    const service = new JobService();
    await service.updateJob("user-1", "job-1", parsed.body);

    assert.equal(args?.data.jobUrl, null);
    assert.equal(args?.data.salaryRange, null);
    assert.equal(args?.data.location, null);
    assert.equal(args?.data.notes, null);
    assert.equal(args?.data.resumeId, null);
  });

  it("stores null when optional fields are cleared with blank strings", async () => {
    let args: { data: Record<string, unknown> } | undefined;
    delegate.findFirst = async () => ownedJob();
    delegate.update = async (a) => {
      args = a as typeof args;
      return { id: "job-1" };
    };

    const service = new JobService();
    await service.updateJob("user-1", "job-1", {
      jobUrl: "   ",
      salaryRange: "  ",
      location: "",
      notes: "   ",
    });

    assert.equal(args?.data.jobUrl, null);
    assert.equal(args?.data.salaryRange, null);
    assert.equal(args?.data.location, null);
    assert.equal(args?.data.notes, null);
  });

  it("trims provided fields and rejects an invalid status before loading the job", async () => {
    let args: { data: Record<string, unknown> } | undefined;
    let queried = false;
    delegate.findFirst = async () => {
      queried = true;
      return ownedJob();
    };
    delegate.update = async (a) => {
      args = a as typeof args;
      return { id: "job-1" };
    };

    const service = new JobService();
    await service.updateJob("user-1", "job-1", {
      companyName: "  Acme  ",
      role: "  Staff Engineer  ",
      status: ApplicationStatus.OFFER,
    });
    assert.equal(args?.data.companyName, "Acme");
    assert.equal(args?.data.role, "Staff Engineer");
    assert.equal(args?.data.status, "OFFER");

    queried = false;
    args = undefined;
    await expectApiError(
      () =>
        service.updateJob("user-1", "job-1", {
          status: "NOT_A_STATUS" as unknown as ApplicationStatus,
        }),
      400,
    );
    assert.equal(queried, false);
    assert.equal(args, undefined);
  });
});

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