import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { JobService } from "../src/services/job.service";
import { ApiError } from "../src/utils/ApiError";

interface JobDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
  create: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
}

interface ResumeDelegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const originalFindFirst = jobDelegate.findFirst;
const originalCreate = jobDelegate.create;
const originalUpdate = jobDelegate.update;
const originalResumeFindFirst = resumeDelegate.findFirst;

afterEach(() => {
  jobDelegate.findFirst = originalFindFirst;
  jobDelegate.create = originalCreate;
  jobDelegate.update = originalUpdate;
  resumeDelegate.findFirst = originalResumeFindFirst;
});

const expectBadRequest = async (run: () => Promise<unknown>): Promise<void> => {
  await assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.statusCode, 400);
    return true;
  });
};

describe("JobService update and create runtime field guards", () => {
  it("updateJob rejects blank or non-string company and role before touching the database", async () => {
    let touched = false;
    jobDelegate.findFirst = async () => {
      touched = true;
      return { id: "job-1", userId: "user-1" };
    };
    jobDelegate.update = async () => {
      touched = true;
      return {};
    };

    const service = new JobService();
    for (const data of [
      { companyName: "   " },
      { role: "" },
      { companyName: 123 },
      { role: ["Engineer"] },
    ]) {
      await expectBadRequest(() =>
        service.updateJob("user-1", "job-1", data as never),
      );
    }
    assert.equal(touched, false);
  });

  it("updateJob rejects non-string optional fields before loading the job", async () => {
    let touched = false;
    jobDelegate.findFirst = async () => {
      touched = true;
      return { id: "job-1", userId: "user-1" };
    };
    jobDelegate.update = async () => {
      touched = true;
      return {};
    };
    resumeDelegate.findFirst = async () => {
      touched = true;
      return { id: "res-1" };
    };

    const service = new JobService();
    for (const data of [
      { jobUrl: 42 },
      { salaryRange: { min: 1 } },
      { location: ["Remote"] },
      { notes: 123 },
      { resumeId: 99 },
    ]) {
      await expectBadRequest(() =>
        service.updateJob("user-1", "job-1", data as never),
      );
    }
    assert.equal(touched, false);
  });

  it("createJob rejects non-string optional fields before creating a record", async () => {
    let touched = false;
    jobDelegate.create = async () => {
      touched = true;
      return {};
    };
    resumeDelegate.findFirst = async () => {
      touched = true;
      return { id: "res-1" };
    };

    const service = new JobService();
    for (const data of [
      { jobUrl: 42 },
      { salaryRange: 100000 },
      { location: true },
      { notes: ["note"] },
      { resumeId: { id: "res-1" } },
    ]) {
      await expectBadRequest(() =>
        service.createJob("user-1", {
          companyName: "Acme",
          role: "Engineer",
          ...(data as Record<string, unknown>),
        } as never),
      );
    }
    assert.equal(touched, false);
  });
});
