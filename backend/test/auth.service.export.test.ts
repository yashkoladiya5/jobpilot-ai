import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AuthService } from "../src/services/auth.service";
import { ApiError } from "../src/utils/ApiError";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

interface ResumeDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

interface JobDelegate {
  findMany: (args: unknown) => Promise<unknown[]>;
}

const userDelegate = prisma.user as unknown as UserDelegate;
const resumeDelegate = prisma.resume as unknown as ResumeDelegate;
const jobDelegate = prisma.jobApplication as unknown as JobDelegate;
const originalUserFindUnique = userDelegate.findUnique;
const originalResumeFindMany = resumeDelegate.findMany;
const originalJobFindMany = jobDelegate.findMany;

afterEach(() => {
  userDelegate.findUnique = originalUserFindUnique;
  resumeDelegate.findMany = originalResumeFindMany;
  jobDelegate.findMany = originalJobFindMany;
});

describe("AuthService.exportUserData", () => {
  it("exports the account with narrow selections", async () => {
    let userArgs: { select?: Record<string, boolean> } | undefined;
    let resumeArgs: { select?: Record<string, boolean> } | undefined;
    let jobArgs: { select?: Record<string, boolean> } | undefined;

    userDelegate.findUnique = async (args) => {
      userArgs = args as typeof userArgs;
      return { id: "user-1", email: "user@example.com", name: "User One" };
    };
    resumeDelegate.findMany = async (args) => {
      resumeArgs = args as typeof resumeArgs;
      return [{ id: "r-1", fileName: "resume.pdf" }];
    };
    jobDelegate.findMany = async (args) => {
      jobArgs = args as typeof jobArgs;
      return [{ id: "j-1", companyName: "Acme", status: "APPLIED" }];
    };

    const service = new AuthService();
    const result = await service.exportUserData("user-1");

    // Only identity fields cross the wire for the user record.
    assert.deepEqual(userArgs?.select, {
      id: true,
      email: true,
      name: true,
      createdAt: true,
    });
    // The export lists every resume and application (its purpose), but with
    // narrow column selections that exclude heavy text fields.
    assert.deepEqual(resumeArgs?.select, {
      id: true,
      fileName: true,
      isPrimary: true,
      createdAt: true,
    });
    assert.deepEqual(jobArgs?.select, {
      id: true,
      companyName: true,
      role: true,
      status: true,
      appliedDate: true,
    });

    assert.equal(result.userInfo.id, "user-1");
    assert.equal(result.resumes.length, 1);
    assert.equal(result.applications.length, 1);
    assert.ok(result.exportedAt);
  });

  it("returns 404 when the account does not exist", async () => {
    userDelegate.findUnique = async () => null;

    const service = new AuthService();
    await assert.rejects(
      () => service.exportUserData("missing"),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, 404);
        return true;
      },
    );
  });
});