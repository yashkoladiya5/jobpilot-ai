import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { ResumeService } from "../src/services/resume.service";
import { ApiError } from "../src/utils/ApiError";

interface Delegate {
  findFirst: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.resume as unknown as Delegate;
const originalFindFirst = delegate.findFirst;

afterEach(() => {
  delegate.findFirst = originalFindFirst;
});

const mockOwnedResume = () => {
  delegate.findFirst = async () => ({
    id: "resume-1",
    userId: "user-1",
    fileName: "resume.pdf",
  });
};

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

describe("ResumeService job-description input guards", () => {
  it("rejects non-string descriptions in keyword analysis endpoints", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    for (const bad of [42, { text: "x".repeat(80) }, null, undefined]) {
      await expectApiError(
        () =>
          service.analyzeMissingKeywords(
            "user-1",
            "resume-1",
            bad as unknown as string,
          ),
        400,
      );
      await expectApiError(
        () =>
          service.matchResumeKeywords(
            "user-1",
            "resume-1",
            bad as unknown as string,
          ),
        400,
      );
    }
  });

  it("rejects a non-string job title in the match report", async () => {
    mockOwnedResume();

    const service = new ResumeService();
    for (const bad of [42, ["Engineer"], { title: "Engineer" }]) {
      await expectApiError(
        () =>
          service.generateJobTitleMatchReport(
            "user-1",
            "resume-1",
            bad as unknown as string,
          ),
        400,
      );
    }
  });
});
